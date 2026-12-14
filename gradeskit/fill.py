"""Fill tool: put final grades and feedback tables into a Moodle grading worksheet.

The flow is stateless. The browser sends the worksheet, the grades data and
the user's choices every time; `preview()` describes what would happen and
`fill()` returns the finished CSV. Nothing is stored on the server.
"""

import json
from dataclasses import dataclass, field

from gradeskit.feedback_html import (
    LAYOUT_HORIZONTAL,
    LAYOUT_VERTICAL,
    FeedbackEntry,
    FeedbackGroup,
    render_feedback_table,
    render_grouped_table,
)
from gradeskit.grades_sheet import ColumnGroup, GradesSheet, analyse_grades_sheet, format_weight
from gradeskit.matching import STATUS_EXACT, STATUS_NONE, STATUS_PROBABLE, Person, match_people
from gradeskit.moodle_worksheet import (
    ROLE_EMAIL,
    ROLE_FEEDBACK,
    ROLE_FULLNAME,
    ROLE_GRADE,
    ROLE_IDENTIFIER,
    Worksheet,
    format_grade,
    write_worksheet,
)
from gradeskit.tabular import parse_number

# Statuses on top of the automatic ones from `gradeskit.matching`.
STATUS_CONFIRMED = "confirmed"
STATUS_MANUAL = "manual"
STATUS_EXCLUDED = "excluded"
APPLIED_STATUSES = {STATUS_EXACT, STATUS_CONFIRMED, STATUS_MANUAL}
NO_STUDENT = -1
UNUSED_ATTEMPT_MARK = "—"

NOTHING_TO_FILL_MESSAGE = "Cap participant té una nota assignada. Revisa la correspondència d'estudiants."
NO_FEEDBACK_COLUMN_WARNING = (
    "La tasca no té activats els «Comentaris de retroacció»: només s'ompliran les qualificacions."
)
EXISTING_GRADES_WARNING = (
    "{count} participants ja tenen una qualificació al Moodle. En pujar el fitxer, marca "
    "«Permet l'actualització de registres que s'hagin modificat més recentment a Moodle que al full "
    "de càlcul»; si no, el Moodle no les substituirà."
)


@dataclass
class FillOptions:
    header_row: int | None = None
    # Whether the row above the header labels the activities; None detects it.
    group_row: bool | None = None
    name_column: int | None = None
    grade_column: int | None = None
    feedback_columns: list[int] | None = None
    layout: str = LAYOUT_HORIZONTAL
    # Column -> weight typed by the teacher; an empty value means no weight.
    # None uses the percents found in the sheet.
    weights: dict[int, str] | None = None
    # Show the footer rows (maximum grades...) under the feedback table.
    include_footer: bool = False
    # Show "—" instead of a 0 for attempts the student did not need.
    hide_unused_attempts: bool = False
    # Participant identifier -> grades sheet row chosen or confirmed by the
    # teacher, or NO_STUDENT to leave that participant untouched.
    matches: dict[str, int] = field(default_factory=dict)

    @classmethod
    def from_json(cls, text: str | None) -> "FillOptions":
        data = json.loads(text) if text else {}

        def optional_int(key: str) -> int | None:
            value = data.get(key)
            return int(value) if isinstance(value, (int, str)) and str(value).lstrip("-").isdigit() else None

        feedback_columns = data.get("feedback_columns")
        weights = data.get("weights")
        return cls(
            header_row=optional_int("header_row"),
            group_row=data["group_row"] if isinstance(data.get("group_row"), bool) else None,
            name_column=optional_int("name_column"),
            grade_column=optional_int("grade_column"),
            feedback_columns=[int(value) for value in feedback_columns] if isinstance(feedback_columns, list) else None,
            layout=LAYOUT_VERTICAL if data.get("layout") == LAYOUT_VERTICAL else LAYOUT_HORIZONTAL,
            weights={int(key): str(value) for key, value in weights.items()} if isinstance(weights, dict) else None,
            include_footer=data.get("include_footer") is True,
            hide_unused_attempts=data.get("hide_unused_attempts") is True,
            matches={str(key): int(value) for key, value in (data.get("matches") or {}).items()},
        )


@dataclass
class ParticipantPlan:
    row: int
    identifier: str
    fullname: str
    status: str
    student_row: int | None = None
    suggested_row: int | None = None
    grade_text: str = ""
    grade_value: str | None = None
    feedback: str | None = None
    replaces_grade: bool = False
    warnings: list[str] = field(default_factory=list)

    @property
    def applied(self) -> bool:
        return self.status in APPLIED_STATUSES and self.student_row is not None

    def to_preview(self, sheet: GradesSheet) -> dict:
        return {
            "identifier": self.identifier,
            "fullname": self.fullname,
            "status": self.status,
            "student_row": self.student_row,
            "suggested_row": self.suggested_row,
            "student_name": sheet.student_name(self.student_row) if self.student_row is not None else "",
            "grade": self.grade_text,
            "applied": self.applied,
            "warnings": self.warnings,
        }


def load_grades_sheet(rows: list[list[str]], options: FillOptions) -> GradesSheet:
    return analyse_grades_sheet(
        rows,
        header_row=options.header_row,
        name_column=options.name_column,
        grade_column=options.grade_column,
        feedback_columns=options.feedback_columns,
        group_row=options.group_row,
    )


def resolve_weights(sheet: GradesSheet, options: FillOptions) -> tuple[dict[int, str], list[int]]:
    """Return the weight shown for each column and the columns with an invalid weight.

    Without choices from the teacher, the percents found in the sheet are used.
    """

    if options.weights is None:
        return sheet.detected_weights, []
    weights: dict[int, str] = {}
    invalid: list[int] = []
    for column, value in options.weights.items():
        if not value.strip() or not 0 <= column < len(sheet.columns):
            continue
        try:
            weights[column] = format_weight(value)
        except ValueError:
            invalid.append(column)
    return weights, invalid


def group_weight(group: ColumnGroup, weights: dict[int, str]) -> str | None:
    """An activity's weight: the first one found in any of its columns."""

    return next((weights[column] for column in group.columns if column in weights), None)


def _with_weight(label: str, weight: str | None) -> str:
    return f"{label} ({weight})" if weight else label


def unused_attempts(group, values: list[str]) -> set[int]:
    """Attempt columns of an activity that hold a 0 only because they were not taken.

    These are the zeros after the last attempt with a grade, when the result
    equals that attempt: "10,00 · 0,00 · 10,00" means there was no second try.
    A 0 that could be a real grade ("6,00 · 0,00 · 1,20") is kept.
    """

    if len(group.columns) < 2:
        return set()
    result = parse_number(values[group.columns.index(group.result_column)])
    attempts = group.columns[:-1]
    numbers = [parse_number(values[position]) for position in range(len(attempts))]
    trailing: set[int] = set()
    for column, number in zip(reversed(attempts), reversed(numbers)):
        if number != 0:
            last = number
            break
        trailing.add(column)
    else:
        return set()
    if result is None or last is None or result == 0 or abs(result - last) > 0.005:
        return set()
    return trailing


def student_feedback(sheet: GradesSheet, student_row: int, options: FillOptions) -> str:
    columns = sheet.feedback_columns
    weights, _ = resolve_weights(sheet, options)
    if sheet.grouped:
        selected = set(columns)
        # Column -> its footer values, one per footer row.
        footers = (
            dict(zip(columns, zip(*sheet.footer_values(columns)))) if options.include_footer and sheet.footer_rows else {}
        )
        row = sheet.rows[student_row]
        hidden = (
            {column for group in sheet.groups for column in unused_attempts(group, [row[index] for index in group.columns])}
            if options.hide_unused_attempts
            else set()
        )
        groups = [
            FeedbackGroup(
                label=_with_weight(group.label, group_weight(group, weights)),
                entries=[
                    FeedbackEntry(
                        sub=sub,
                        value=UNUSED_ATTEMPT_MARK if column in hidden else row[column],
                        footers=list(footers.get(column, ())),
                        result=column == group.result_column,
                        final=column == sheet.grade_column,
                    )
                    for column, sub in zip(group.columns, group.subs)
                    if column in selected
                ],
            )
            for group in sheet.groups
        ]
        return render_grouped_table(groups, title=sheet.title, layout=options.layout)
    return render_feedback_table(
        headers=[
            f"{sheet.columns[column]} ({weights[column]})" if column in weights else sheet.columns[column]
            for column in columns
        ],
        values=[sheet.rows[student_row][column] for column in columns],
        footer_rows=sheet.footer_values(columns) if options.include_footer else [],
        title=sheet.title,
        layout=options.layout,
        final_index=columns.index(sheet.grade_column) if sheet.grade_column in columns else None,
    )


def plan_participants(
    worksheet: Worksheet, sheet: GradesSheet, options: FillOptions
) -> tuple[list[ParticipantPlan], list[int]]:
    """Decide, for each participant, which student row (if any) fills it.

    Returns the plans and the student rows that no participant uses.
    """

    participant_rows = worksheet.participant_rows()
    participants = [
        Person(key=row, name=worksheet.cell(row, ROLE_FULLNAME), email=worksheet.cell(row, ROLE_EMAIL))
        for row in participant_rows
    ]
    students = [Person(key=row, name=sheet.student_name(row)) for row in sheet.student_rows]
    automatic = match_people(participants, students)
    valid_students = set(sheet.student_rows)

    plans: list[ParticipantPlan] = []
    for row in participant_rows:
        match = automatic[row]
        plans.append(
            ParticipantPlan(
                row=row,
                identifier=worksheet.cell(row, ROLE_IDENTIFIER),
                fullname=worksheet.cell(row, ROLE_FULLNAME) or worksheet.cell(row, ROLE_EMAIL),
                status=match.status,
                student_row=match.candidate,
                suggested_row=match.candidate,
            )
        )

    # The teacher's choices win; a student they assign by hand is taken away
    # from any automatic match.
    taken_by_choice: set[int] = set()
    for plan in plans:
        choice = options.matches.get(plan.identifier)
        if choice is None:
            continue
        if choice == NO_STUDENT:
            plan.status, plan.student_row = STATUS_EXCLUDED, None
        elif choice in valid_students:
            plan.status = STATUS_CONFIRMED if choice == plan.suggested_row else STATUS_MANUAL
            plan.student_row = choice
            taken_by_choice.add(choice)
    for plan in plans:
        if plan.identifier not in options.matches and plan.student_row in taken_by_choice:
            plan.status, plan.student_row = STATUS_NONE, None

    max_grade = worksheet.max_grade()
    has_feedback = ROLE_FEEDBACK in worksheet.columns
    for plan in plans:
        if plan.student_row is None:
            continue
        plan.grade_text = sheet.rows[plan.student_row][sheet.grade_column]
        grade = parse_number(plan.grade_text)
        if grade is None:
            plan.warnings.append(f"La qualificació «{plan.grade_text}» no és numèrica: no s'importarà.")
        elif grade < 0 or (max_grade is not None and grade > max_grade):
            plan.warnings.append(
                f"La qualificació {plan.grade_text} és fora del rang permès (0–{format_grade(max_grade or 0, ',')}): "
                "el Moodle la ignoraria."
            )
        else:
            plan.grade_value = format_grade(grade, worksheet.decimal_separator)
        if not worksheet.grade_can_change(plan.row):
            plan.warnings.append("El Moodle indica que aquesta qualificació no es pot canviar.")
        existing = worksheet.cell(plan.row, ROLE_GRADE)
        plan.replaces_grade = existing not in ("", "-")
        if has_feedback:
            plan.feedback = student_feedback(sheet, plan.student_row, options)

    used = {plan.student_row for plan in plans if plan.student_row is not None}
    unused = [row for row in sheet.student_rows if row not in used]
    return plans, unused


def preview(worksheet: Worksheet | None, grade_rows: list[list[str]] | None, options: FillOptions) -> dict:
    """Describe the worksheet, the grades sheet and the planned changes.

    Either input may be missing while the user is still filling the form; the
    response then describes only what is available.
    """

    result: dict = {
        "worksheet": worksheet.to_preview() if worksheet else None,
        "grades": None,
        "feedback_sample": None,
        "participants": [],
        "unused": [],
        "summary": None,
        "warnings": [],
    }
    if not grade_rows:
        return result

    sheet = load_grades_sheet(grade_rows, options)
    result["grades"] = sheet.to_preview()
    weights, invalid_weights = resolve_weights(sheet, options)
    result["grades"]["weights"] = {str(column): weight for column, weight in weights.items()}
    result["grades"]["invalid_weights"] = invalid_weights
    if sheet.student_rows:
        result["feedback_sample"] = student_feedback(sheet, sheet.student_rows[0], options)
    if worksheet is None:
        return result

    plans, unused = plan_participants(worksheet, sheet, options)
    result["participants"] = [plan.to_preview(sheet) for plan in plans]
    result["unused"] = [{"row": row, "name": sheet.student_name(row)} for row in unused]
    applied = [plan for plan in plans if plan.applied]
    if applied:
        result["feedback_sample"] = applied[0].feedback or result["feedback_sample"]
    result["summary"] = {
        "participants": len(plans),
        "applied": len(applied),
        "pending": sum(1 for plan in plans if plan.status == STATUS_PROBABLE),
        "unmatched": sum(1 for plan in plans if plan.student_row is None),
    }
    if ROLE_FEEDBACK not in worksheet.columns:
        result["warnings"].append(NO_FEEDBACK_COLUMN_WARNING)
    replaced = sum(1 for plan in applied if plan.replaces_grade and plan.grade_value is not None)
    if replaced:
        result["warnings"].append(EXISTING_GRADES_WARNING.format(count=replaced))
    return result


def fill(worksheet: Worksheet, grade_rows: list[list[str]], options: FillOptions) -> bytes:
    """Return the worksheet CSV with grades and feedback for matched participants."""

    sheet = load_grades_sheet(grade_rows, options)
    plans, _ = plan_participants(worksheet, sheet, options)
    updates: dict[int, dict[str, str]] = {}
    for plan in plans:
        if not plan.applied:
            continue
        values = {}
        if plan.grade_value is not None:
            values[ROLE_GRADE] = plan.grade_value
        if plan.feedback is not None:
            values[ROLE_FEEDBACK] = plan.feedback
        if values:
            updates[plan.row] = values
    if not updates:
        raise ValueError(NOTHING_TO_FILL_MESSAGE)
    return write_worksheet(worksheet, updates)
