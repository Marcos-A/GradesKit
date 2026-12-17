// Fill tool: send the worksheet and the grades to the server, show the
// detected structure and the student matching, and download the filled CSV.
// All decisions are made server-side; this script only renders and collects
// the teacher's choices.

(() => {
  const NO_STUDENT = -1;
  const HEADER_ROW_CHOICES = 15;
  const STATUS_LABELS = {
    exact: "Coincideix",
    confirmed: "Confirmat",
    manual: "Triat a mà",
    probable: "Per confirmar",
    none: "Sense nota",
    excluded: "Exclòs",
  };

  const alerts = document.getElementById("fill-alerts");
  const worksheetInput = document.getElementById("worksheet-input");
  const worksheetZone = document.getElementById("worksheet-zone");
  const worksheetStatus = document.getElementById("worksheet-status");
  const segments = Array.from(document.querySelectorAll("#panel-fill .segment[data-source]"));
  const pasteBlock = document.getElementById("grades-paste-block");
  const fileBlock = document.getElementById("grades-file-block");
  const gradesText = document.getElementById("grades-text");
  const gradesFileInput = document.getElementById("grades-file-input");
  const gradesZone = document.getElementById("grades-zone");
  const gradesFileStatus = document.getElementById("grades-file-status");
  const review = document.getElementById("fill-review");
  const headerRowSelect = document.getElementById("opt-header-row");
  const nameColumnSelect = document.getElementById("opt-name-column");
  const gradeColumnSelect = document.getElementById("opt-grade-column");
  const layoutSegments = Array.from(document.querySelectorAll("#opt-layout .segment"));
  const feedbackColumns = document.getElementById("opt-feedback-columns");
  const feedbackSubs = document.getElementById("opt-feedback-subs");
  const weightsHelp = document.getElementById("weights-help");
  const identifiersHelp = document.getElementById("identifiers-help");
  const includeFooterField = document.getElementById("opt-include-footer-field");
  const includeFooterInput = document.getElementById("opt-include-footer");
  const hideUnusedField = document.getElementById("opt-hide-unused-field");
  const hideUnusedInput = document.getElementById("opt-hide-unused");
  const sheetPreview = document.getElementById("sheet-preview");
  const feedbackSample = document.getElementById("feedback-sample");
  const matchSection = document.getElementById("match-section");
  const matchSummary = document.getElementById("match-summary");
  const fillWarnings = document.getElementById("fill-warnings");
  const matchBody = document.getElementById("match-body");
  const unusedStudents = document.getElementById("unused-students");
  const downloadButton = document.getElementById("fill-download");

  const state = {
    worksheet: null,
    source: "paste",
    gradesFile: null,
    options: emptyOptions(),
    matches: {},
    result: null,
    requestId: 0,
  };

  function emptyOptions() {
    return {
      header_row: null,
      group_row: null,
      name_column: null,
      grade_column: null,
      feedback_columns: null,
      layout: layoutSegments.find((segment) => segment.classList.contains("is-active")).dataset.layout,
      weights: null,
      include_footer: includeFooterInput.checked,
      hide_unused_attempts: hideUnusedInput.checked,
    };
  }

  // The table orientation is remembered like the grades source.
  const LAYOUT_KEY = "gradeskit.fill.layout";

  function savedLayout() {
    try {
      return localStorage.getItem(LAYOUT_KEY) === "vertical" ? "vertical" : "horizontal";
    } catch {
      return "horizontal";
    }
  }

  function rememberLayout(layout) {
    try {
      localStorage.setItem(LAYOUT_KEY, layout);
    } catch {
      // Not remembered; the choice still applies until the page is reloaded.
    }
  }

  function selectLayout(layout) {
    state.options.layout = layout;
    for (const segment of layoutSegments) {
      const isActive = segment.dataset.layout === layout;
      segment.classList.toggle("is-active", isActive);
      segment.setAttribute("aria-pressed", String(isActive));
    }
  }

  function hasGrades() {
    return state.source === "paste" ? gradesText.value.trim() !== "" : state.gradesFile !== null;
  }

  function buildFormData() {
    const formData = new FormData();
    if (state.worksheet) {
      formData.append("worksheet", state.worksheet, state.worksheet.name);
    }
    if (state.source === "file" && state.gradesFile) {
      formData.append("grades_file", state.gradesFile, state.gradesFile.name);
    } else if (state.source === "paste") {
      formData.append("grades_text", gradesText.value);
    }
    formData.append("options", JSON.stringify({ ...state.options, matches: state.matches }));
    return formData;
  }

  // --- Server round trips -------------------------------------------------

  async function refreshPreview() {
    if (!state.worksheet && !hasGrades()) {
      state.result = null;
      showError(alerts, "");
      render();
      return;
    }

    // Ignore responses that arrive after a newer request was sent.
    const requestId = ++state.requestId;
    const response = await fetch("/api/fill/preview", { method: "POST", body: buildFormData() });
    if (requestId !== state.requestId) {
      return;
    }
    if (!response.ok) {
      state.result = null;
      showError(alerts, await readError(response));
      render();
      return;
    }
    showError(alerts, "");
    state.result = await response.json();
    render();
  }

  let previewTimer = null;
  function schedulePreview(delay = 0) {
    window.clearTimeout(previewTimer);
    previewTimer = window.setTimeout(refreshPreview, delay);
  }

  async function download() {
    const response = await fetch("/fill", { method: "POST", body: buildFormData() });
    if (!response.ok) {
      showError(alerts, await readError(response));
      return;
    }
    await downloadResponse(response, "full-omplert.csv");
  }

  // --- Rendering ----------------------------------------------------------

  function option(value, label, selected) {
    return `<option value="${value}"${selected ? " selected" : ""}>${escapeHtml(label)}</option>`;
  }

  function truncate(text, length = 60) {
    return text.length > length ? `${text.slice(0, length - 1)}…` : text;
  }

  function renderWorksheetStatus() {
    const info = state.result && state.result.worksheet;
    if (!state.worksheet) {
      worksheetStatus.innerHTML = '<span class="upload-placeholder">Encara no s\'ha seleccionat cap fitxer.</span>';
      return;
    }
    const chip = `<span class="upload-chip">${escapeHtml(state.worksheet.name)}</span>`;
    if (!info) {
      worksheetStatus.innerHTML = chip;
      return;
    }
    const details = [
      `Moodle en ${info.language_name}`,
      `${info.participants} participants`,
      info.max_grade !== null ? `qualificació màxima ${String(info.max_grade).replace(".", ",")}` : null,
    ].filter(Boolean);
    worksheetStatus.innerHTML = `${chip}<span class="upload-detail">${escapeHtml(details.join(" · "))}</span>`;
  }

  function renderGradesFileStatus() {
    gradesFileStatus.innerHTML = state.gradesFile
      ? `<span class="upload-chip">${escapeHtml(state.gradesFile.name)}</span>`
      : '<span class="upload-placeholder">Encara no s\'ha seleccionat cap fitxer.</span>';
  }

  // A row above the header can label the activities when it has several
  // labels and is not a row of weights: percents, maybe with extra points
  // ("+2"), as the server reads them.
  function canBeGroupRow(row) {
    const filled = row.filter(Boolean);
    const percent = (cell) => /^\d+(?:[.,]\d+)?\s*%$/.test(cell.trim());
    const bonus = (cell) => /^\+\s*\d+(?:[.,]\d+)?$/.test(cell.trim());
    const weights = filled.some(percent) && filled.every((cell) => percent(cell) || bonus(cell));
    return filled.length >= 2 && !weights;
  }

  // Options are "3" (header on row 3) or "3+" (rows 2 and 3, activity labels
  // on top).
  function headerRowOptions(grades) {
    const rows = grades.rows.slice(0, HEADER_ROW_CHOICES);
    const twoRows = grades.group_row !== null;
    return rows
      .flatMap((row, index) => {
        const single = option(index, `Fila ${index + 1}: ${truncate(row.filter(Boolean).join(" · "))}`, index === grades.header_row && !twoRows);
        if (index === 0 || !canBeGroupRow(rows[index - 1])) return [single];
        const label = `Files ${index}–${index + 1}: ${truncate(rows[index - 1].filter(Boolean).join(" · "))}`;
        return [single, option(`${index}+`, label, index === grades.header_row && twoRows)];
      })
      .join("");
  }

  function weightField(key, label, weight, invalid) {
    return `<input type="text" class="weight-input${invalid ? " is-invalid" : ""}" data-weight="${key}" value="${escapeHtml(weight)}" placeholder="pes" inputmode="decimal" autocomplete="off" aria-label="Pes de ${escapeHtml(label)}"${invalid ? ' title="No és un percentatge ni uns punts extra vàlids"' : ""}>`;
  }

  function columnCheck(index, label, checked) {
    return `<label><input type="checkbox" value="${index}"${checked ? " checked" : ""}><span>${escapeHtml(label)}</span></label>`;
  }

  // Each activity gets one chip; its weight goes with the activity, keyed by
  // the result column.
  function columnChips(grades) {
    const invalid = new Set(grades.invalid_weights);
    const typedWeight = (index) => (state.options.weights ? state.options.weights[index] || "" : "");
    return grades.groups
      .map((group) => {
        const columns = group.columns.filter((index) => index !== grades.name_column);
        if (!columns.length) return "";
        const key = group.columns[group.columns.length - 1];
        // A weight that could not be read keeps the teacher's text so it can be fixed.
        const found = group.columns.map((index) => grades.weights[index]).find(Boolean) || "";
        const weight = invalid.has(key) ? typedWeight(key) : found;
        const field = weightField(key, group.label, weight, invalid.has(key));
        if (group.columns.length === 1) {
          return `<span class="chip-toggle">${columnCheck(key, group.label, grades.feedback_columns.includes(key))}${field}</span>`;
        }
        const subs = group.columns
          .map((index, position) => columnCheck(index, group.subs[position], grades.feedback_columns.includes(index)))
          .join("");
        return `<span class="chip-toggle chip-group"><span class="chip-group-label">${escapeHtml(group.label)}</span><span class="chip-group-columns">${subs}</span>${field}</span>`;
      })
      .join("");
  }

  // Shortcuts that tick or untick one column label ("intent 2", "total") in
  // every activity at once.
  function renderSubFilter(grades) {
    const labels = new Map();
    for (const group of grades.groups) {
      if (group.columns.length < 2) continue;
      group.columns.forEach((index, position) => {
        // Same comparison as the comment grid: no case, accents or spaces.
        const key = group.subs[position].normalize("NFD").replace(/\p{Mn}/gu, "").toLocaleLowerCase().replace(/\s+/g, "");
        if (!labels.has(key)) labels.set(key, { label: group.subs[position], columns: [] });
        labels.get(key).columns.push(index);
      });
    }
    // Attempts first, then the result labels ("total"), as in the sheet.
    const isResult = ({ columns }) => grades.groups.some((group) => group.columns.length > 1 && group.columns[group.columns.length - 1] === columns[0]);
    const ordered = Array.from(labels.values()).sort((a, b) => isResult(a) - isResult(b));
    feedbackSubs.hidden = labels.size < 2;
    feedbackSubs.innerHTML = feedbackSubs.hidden
      ? ""
      : `<span>Inclou a cada activitat:</span>${ordered
          .map(({ label, columns }) => {
            const chosen = columns.filter((index) => grades.feedback_columns.includes(index)).length;
            const checked = chosen === columns.length ? " checked" : "";
            return `<label class="inline-check"><input type="checkbox" data-sub-columns="${columns.join(",")}" data-partial="${chosen > 0 && chosen < columns.length}"${checked}><span>${escapeHtml(label)}</span></label>`;
          })
          .join("")}`;
    for (const input of feedbackSubs.querySelectorAll("[data-partial='true']")) input.indeterminate = true;
  }

  function renderSettings(grades) {
    headerRowSelect.innerHTML = headerRowOptions(grades);
    nameColumnSelect.innerHTML = grades.columns
      .map((label, index) => option(index, label, index === grades.name_column))
      .join("");
    gradeColumnSelect.innerHTML = grades.columns
      .map((label, index) => option(index, label + (index === grades.columns.length - 1 ? " (última columna)" : ""), index === grades.grade_column))
      .join("");
    // The chips are rebuilt on every preview, so keep the focus on the weight
    // field the teacher moved to.
    const focused = document.activeElement && document.activeElement.dataset.weight;
    feedbackColumns.innerHTML = columnChips(grades);
    renderSubFilter(grades);
    syncFeedbackSelection();
    if (focused !== undefined) {
      const field = feedbackColumns.querySelector(`[data-weight="${focused}"]`);
      if (field) field.focus();
    }

    const found = Object.keys(grades.detected_weights).length > 0;
    if (grades.invalid_weights.length) {
      weightsHelp.textContent = "Algun pes no és un percentatge vàlid i no es mostrarà. Exemples acceptats: 50%, 50, 12,5% o +2 (punts extra).";
    } else if (state.options.weights === null && !found) {
      weightsHelp.textContent = "No s'han trobat percentatges a les notes finals. Si vols mostrar el pes de cada apartat, escriu-lo al costat de la columna.";
    } else {
      weightsHelp.textContent = "El pes es mostra a la capçalera de cada columna, per exemple «Examen (50%)». Deixa'l buit per no mostrar-lo.";
    }

    const identifiers = grades.identifier_columns.map((index) => grades.columns[index]);
    identifiersHelp.hidden = identifiers.length === 0;
    identifiersHelp.textContent = identifiers.length
      ? `Les columnes amb identificadors (${identifiers.join(", ")}) no s’inclouen al comentari si no les marques.`
      : "";

    includeFooterField.hidden = grades.footer_rows.length === 0;
    includeFooterInput.checked = state.options.include_footer;
    hideUnusedField.hidden = !grades.grouped;
    hideUnusedInput.checked = state.options.hide_unused_attempts;
  }

  function renderSheetPreview(grades) {
    const roles = grades.columns.map((_, index) => {
      if (index === grades.name_column) return '<span class="role role-name">Nom</span>';
      if (index === grades.grade_column) return '<span class="role role-grade">Qualificació</span>';
      if (grades.feedback_columns.includes(index)) return '<span class="role">Comentari</span>';
      return "";
    });
    const studentRows = new Set(grades.student_rows);
    const footerRows = new Set(grades.footer_rows.concat(grades.weight_rows));

    const body = grades.rows
      .map((row, rowIndex) => {
        let rowClass = "row-ignored";
        if (footerRows.has(rowIndex)) rowClass = "row-footer";
        else if (rowIndex === grades.group_row) rowClass = "row-header";
        else if (rowIndex < grades.header_row) rowClass = "row-title";
        else if (rowIndex === grades.header_row) rowClass = "row-header";
        else if (studentRows.has(rowIndex)) rowClass = "row-student";
        const cells = row
          .map((cell, columnIndex) => {
            const classes = [];
            if (columnIndex === grades.grade_column) classes.push("col-grade");
            if (columnIndex === grades.name_column) classes.push("col-name");
            if (!grades.feedback_columns.includes(columnIndex) && columnIndex !== grades.name_column) classes.push("col-off");
            return `<td class="${classes.join(" ")}">${escapeHtml(cell)}</td>`;
          })
          .join("");
        return `<tr class="${rowClass}">${cells}</tr>`;
      })
      .join("");
    sheetPreview.innerHTML = `<table><thead><tr>${roles.map((role) => `<th>${role}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>`;
  }

  function renderMatches(result) {
    const grades = result.grades;
    const summary = result.summary;
    matchSection.hidden = !summary;
    if (!summary) {
      return;
    }

    const parts = [`<strong>${summary.applied}</strong> de ${summary.participants} participants s’ompliran`];
    if (summary.pending) parts.push(`<strong>${summary.pending}</strong> per confirmar`);
    if (summary.unmatched) parts.push(`${summary.unmatched} sense nota (es deixen com estan)`);
    matchSummary.innerHTML = parts.join(" · ");

    fillWarnings.innerHTML = result.warnings
      .map((warning) => `<div class="alert warning">${escapeHtml(warning)}</div>`)
      .join("");

    const studentOptions = grades.student_rows.map((row) => [row, grades.rows[row][grades.name_column]]);
    matchBody.innerHTML = result.participants
      .map((participant) => {
        const selected = participant.student_row ?? NO_STUDENT;
        const options = [option(NO_STUDENT, "— Sense nota —", selected === NO_STUDENT)]
          .concat(studentOptions.map(([row, name]) => option(row, name, row === selected)))
          .join("");
        const confirm = participant.status === "probable"
          ? `<button type="button" class="link-button" data-confirm="${escapeHtml(participant.identifier)}" data-row="${participant.student_row}">Confirma</button>`
          : "";
        const warnings = participant.warnings
          .map((warning) => `<small class="row-warning">${escapeHtml(warning)}</small>`)
          .join("");
        return `<tr class="status-${participant.status}">
          <td>${escapeHtml(participant.fullname)}${warnings}</td>
          <td><select data-identifier="${escapeHtml(participant.identifier)}" aria-label="Estudiant per a ${escapeHtml(participant.fullname)}">${options}</select></td>
          <td class="grade-cell">${escapeHtml(participant.grade)}</td>
          <td><span class="status status-badge-${participant.status}">${STATUS_LABELS[participant.status]}</span>${confirm}</td>
        </tr>`;
      })
      .join("");

    unusedStudents.innerHTML = result.unused.length
      ? `<p class="unused-title">Estudiants de les notes finals sense participant al Moodle (${result.unused.length}):</p>
         <div class="upload-list">${result.unused.map((student) => `<span class="upload-chip muted-chip">${escapeHtml(student.name)}</span>`).join("")}</div>`
      : "";
  }

  function render() {
    renderWorksheetStatus();
    renderGradesFileStatus();
    const result = state.result;
    const grades = result && result.grades;
    review.hidden = !grades;
    if (grades) {
      renderSettings(grades);
      renderSheetPreview(grades);
      feedbackSample.innerHTML = result.feedback_sample || '<p class="upload-placeholder">Cap columna seleccionada.</p>';
      renderMatches(result);
    }
    downloadButton.disabled = !(result && result.summary && result.summary.applied > 0);
  }

  // --- Inputs ---------------------------------------------------------------

  function resetGradeChoices() {
    state.options = emptyOptions();
    state.matches = {};
  }

  // Each zone opens its file picker on click or Enter/Space and also takes
  // a dragged file; `onFile` receives the chosen file.
  function bindUploadZone(zone, input, onFile) {
    zone.addEventListener("click", () => input.click());
    zone.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        input.click();
      }
    });
    input.addEventListener("change", () => {
      const file = input.files[0];
      input.value = "";
      if (file) onFile(file);
    });
    bindFileDrop(zone, input, alerts, ([file]) => {
      showError(alerts, "");
      onFile(file);
    });
  }

  bindUploadZone(worksheetZone, worksheetInput, (file) => {
    state.worksheet = file;
    state.matches = {};
    schedulePreview();
  });

  bindUploadZone(gradesZone, gradesFileInput, (file) => {
    state.gradesFile = file;
    resetGradeChoices();
    schedulePreview();
  });

  gradesText.addEventListener("input", () => {
    resetGradeChoices();
    schedulePreview(400);
  });

  function selectSource(source) {
    state.source = source;
    for (const segment of segments) {
      const isActive = segment.dataset.source === source;
      segment.classList.toggle("is-active", isActive);
      segment.setAttribute("aria-pressed", String(isActive));
    }
    pasteBlock.hidden = source !== "paste";
    fileBlock.hidden = source !== "file";
  }

  // The last choice is remembered in this browser only. Storage can be
  // blocked (private windows), so failures fall back to pasting.
  const SOURCE_KEY = "gradeskit.fill.source";

  function savedSource() {
    try {
      return localStorage.getItem(SOURCE_KEY) === "file" ? "file" : "paste";
    } catch {
      return "paste";
    }
  }

  function rememberSource(source) {
    try {
      localStorage.setItem(SOURCE_KEY, source);
    } catch {
      // Not remembered; the choice still applies until the page is reloaded.
    }
  }

  for (const segment of segments) {
    segment.addEventListener("click", () => {
      selectSource(segment.dataset.source);
      rememberSource(state.source);
      resetGradeChoices();
      schedulePreview();
    });
  }
  selectSource(savedSource());

  headerRowSelect.addEventListener("change", () => {
    // A different header row changes every column, so the other choices are
    // detected again.
    resetGradeChoices();
    state.options.header_row = Number.parseInt(headerRowSelect.value, 10);
    state.options.group_row = headerRowSelect.value.endsWith("+");
    schedulePreview();
  });

  nameColumnSelect.addEventListener("change", () => {
    state.options.name_column = Number(nameColumnSelect.value);
    state.options.feedback_columns = null;
    state.matches = {};
    schedulePreview();
  });

  gradeColumnSelect.addEventListener("change", () => {
    state.options.grade_column = Number(gradeColumnSelect.value);
    schedulePreview();
  });

  for (const segment of layoutSegments) {
    segment.addEventListener("click", () => {
      if (segment.dataset.layout === state.options.layout) return;
      selectLayout(segment.dataset.layout);
      rememberLayout(state.options.layout);
      schedulePreview();
    });
  }
  selectLayout(savedLayout());

  const syncFeedbackSelection = bindColumnSelection(feedbackColumns, document.getElementById("opt-feedback-select-all"), (selected) => {
    state.options.feedback_columns = selected;
    schedulePreview();
  });

  feedbackSubs.addEventListener("change", (event) => {
    const columns = event.target.dataset.subColumns;
    if (columns === undefined) return;
    for (const index of columns.split(",")) {
      const input = feedbackColumns.querySelector(`input[type="checkbox"][value="${index}"]`);
      if (input) input.checked = event.target.checked;
    }
    state.options.feedback_columns = syncFeedbackSelection();
    schedulePreview();
  });

  feedbackColumns.addEventListener("change", (event) => {
    if (event.target.dataset.weight === undefined) return;
    // Once the teacher edits a weight, every field is sent as it stands.
    state.options.weights = Object.fromEntries(
      Array.from(feedbackColumns.querySelectorAll("[data-weight]")).map((input) => [input.dataset.weight, input.value]),
    );
    schedulePreview();
  });

  feedbackColumns.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.target.dataset.weight !== undefined) {
      event.preventDefault();
      event.target.blur();
    }
  });

  hideUnusedInput.addEventListener("change", () => {
    state.options.hide_unused_attempts = hideUnusedInput.checked;
    schedulePreview();
  });

  includeFooterInput.addEventListener("change", () => {
    state.options.include_footer = includeFooterInput.checked;
    schedulePreview();
  });

  matchBody.addEventListener("change", (event) => {
    const select = event.target.closest("select[data-identifier]");
    if (select) {
      state.matches[select.dataset.identifier] = Number(select.value);
      schedulePreview();
    }
  });

  matchBody.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-confirm]");
    if (button) {
      state.matches[button.dataset.confirm] = Number(button.dataset.row);
      schedulePreview();
    }
  });

  downloadButton.addEventListener("click", download);
  render();
})();
