# GradesKit

**Català** · [English](README.en.md)

GradesKit és un petit conjunt d'eines de qualificacions per al programari
Moodle™, disponible a <https://gradeskit.marcos-a.com/>. La interfície és en
català.

Cada eina té la seva pestanya i la seva adreça (`#combina`, `#omple`,
`#afegeix`). Si l'adreça no en porta cap, la pàgina s'obre a l'última eina
usada en aquell navegador.

Abans es deia MoodleGradesMerger. Es va reanomenar perquè la política de marca
de Moodle no permet «Moodle» en noms de programari ni de domini. El repositori
va passar de `Marcos-A/MoodleGradesMerger` a
[`Marcos-A/GradesKit`](https://github.com/Marcos-A/GradesKit); GitHub
redirigeix l'adreça antiga.

## Combina qüestionaris

Aquesta eina combina diverses exportacions CSV de qüestionaris del Moodle en un
sol fitxer de resultats. Es pot fer servir com a:

- una aplicació web per pujar fitxers CSV i baixar el resultat combinat en `CSV` o `XLSX`
- una CLI que manté el funcionament de l'script original amb carpetes locals de fitxers CSV

### Què accepta l'eina

L'aplicació web accepta:

- un o més fitxers CSV exportats del Moodle
- un fitxer ZIP que contingui fitxers CSV exportats del Moodle

Els fitxers es poden arrossegar a la zona de pujada o triar amb un clic; de
totes dues maneres substitueixen la selecció anterior. Els fitxers arrossegats
amb una altra extensió es rebutgen.

Les pujades de carpetes i els arxius TAR/TGZ ja no formen part del flux web. Així la interfície és més senzilla i s'eviten comportaments que depenen del navegador.

### Què conté el fitxer generat

El fitxer combinat s'agrupa per estudiant i exercici.

- El resultat manté el nom de l'estudiant com a `Cognoms, Nom`.
- La columna de correu electrònic s'usa internament per relacionar el mateix estudiant entre fitxers, però no s'inclou al resultat final que es baixa.
- Els exercicis s'ordenen alfabèticament perquè execucions repetides donin el mateix ordre de columnes.

Hi ha dues disposicions del resultat, segons l'estratègia de qualificació:

#### `highest`

És el comportament original del repositori.

Per a cada exercici, el resultat conté una sola columna de nota final amb la millor nota vàlida.

#### `average` i `weighted`

Aquestes estratègies conserven més detall al fitxer que es baixa:

- una columna per intent: `intent 1`, `intent 2`, etc.
- una columna `total` amb la nota final usada per a aquell exercici

Encara que un exercici només tingui un intent, el resultat mostra `intent 1` i `total` perquè la forma de la taula sigui sempre la mateixa.

### Estratègies de qualificació

L'aplicació ofereix tres estratègies:

- `highest` (*Només la nota més alta*): conserva només la nota vàlida més alta
- `average` (*Mitjana de les notes vàlides*): fa la mitjana de totes les notes vàlides
- `weighted` (*Ponderar la nota més alta*): assigna un percentatge a la nota vàlida més alta i reparteix el percentatge restant a parts iguals entre les altres notes vàlides

A `average` i `weighted`, els intents amb nota zero o sense tramesa s'ignoren. Això segueix la regla de nota ponderada que el projecte aplica des de sempre i evita que les marques de feina no feta del Moodle abaixin el resultat.

Si un exercici només té una nota vàlida, aquesta nota s'usa directament en totes les estratègies.

### Percentatge de ponderació

A l'aplicació web, el camp de ponderació sempre s'interpreta com un percentatge.

- Si l'usuari omet el signe `%`, la interfície l'afegeix automàticament.
- S'accepten percentatges enters i decimals.
- L'interval permès va de `0` a `100`.
- La interfície web mostra els decimals amb coma, per exemple `12,5%`.

Exemples d'entrades web acceptades:

- `80%`
- `80`
- `12,5%`
- `12,5`

La CLI continua sent una mica més permissiva per compatibilitat i encara accepta proporcions com `0.8`.

### Què s'espera dels CSV del Moodle

L'analitzador espera que les capçaleres de l'exportació del Moodle continguin aquestes etiquetes en català:

- `Adreça electrònica` per al correu electrònic
- `Nom` per al nom
- `Cognoms` per als cognoms
- `Qualificació` per a la nota

Si el vostre Moodle exporta noms de columna diferents, actualitzeu els marcadors a [`gradeskit/quiz_merge.py`](gradeskit/quiz_merge.py).

## Omple una tasca

Aquesta eina omple les columnes de **qualificació** i de **comentaris de
retroacció** del full de qualificacions d'una tasca amb les notes finals del
docent, a punt per tornar-lo a pujar al Moodle.

### Entrades

1. El CSV del full de qualificacions, sense modificar. A la tasca: *Trameses*
   → *Descarrega el full de càlcul per qualificar*. La tasca ha de tenir
   activats el «Full de qualificació fora de línia» i els «Comentaris de
   retroacció».
2. Les notes finals, enganxades des d'un full de càlcul (en copiar cel·les,
   els valors que es veuen passen al porta-retalls com a text separat per
   tabulacions, de manera que les fórmules i el format s'ignoren) o pujades
   com a CSV (amb comes o punts i coma, en UTF-8 o Windows-1252). L'última
   opció triada es recorda al navegador (`localStorage`).

Els fitxers es poden arrossegar a qualsevol de les dues zones de pujada o
triar amb un clic. Un fitxer arrossegat amb una altra extensió es rebutja
abans d'enviar-lo.

### Com es llegeix el full de notes

- La fila de capçalera és la que hi ha just a sobre del primer estudiant, de
  manera que les files de títol com `TOTAL A1 (1a convocatòria)` se salten i
  s'usen com a títol de la taula de retroacció.
- Es reconeixen les **capçaleres de dues files**: quan la fila de sobre la
  capçalera indica les activitats (`Conceptes 01` combinada sobre
  `intent 1 · intent 2 · total`), les columnes s'agrupen per activitat. Les
  activitats poden tenir qualsevol nombre de columnes (dos, tres o quatre
  intents i un total), i l'última columna de cada activitat n'és el resultat.
  Una activitat d'una sola columna pren el nom de les dues cel·les de
  capçalera (`Projecte` sobre `final` → `Projecte final`), o només de la de
  dalt quan la de sota és buida. La fila de sobre la capçalera només compta
  com a etiquetes d'activitat quan almenys dues de les seves cel·les són
  sobre columnes de notes, de manera que un títol repartit en dues cel·les
  (`Curs 2025-26` … `Grup A`) continua sent un títol. La llista *Fila de
  capçalera* ofereix *Files 1–2* per activar o desactivar l'agrupació.
- La columna de noms és aquella els valors de la qual s'assemblen més a noms
  (`Cognoms, Nom` o `Nom Cognoms`).
- La **nota és l'última columna** per defecte; se'n pot triar qualsevol altra.
- Les cel·les amb percentatge (`50%`) de les files posteriors a l'últim
  estudiant, o d'una fila de percentatges a sobre de la capçalera, es llegeixen
  com el **pes** de cada columna i es mostren a la seva capçalera de
  retroacció: `Examen (50%)`. Les columnes la capçalera de les quals ja
  inclou un percentatge no en reben un segon. Un percentatge entre parèntesis
  al final d'una capçalera es mostra en lletra més petita. En un full agrupat,
  el pes pertany a tota l'activitat, sigui quina sigui la columna que el
  contingui.
- Una activitat opcional que suma punts en lloc d'un percentatge (`+2`) els
  rep com a pes, `Conceptes 04 [OPCIONAL] (+2)`, també en lletra més petita.
  Una cel·la així només es llegeix com a pes en una fila que també conté
  percentatges; en altres llocs continua sent un valor normal del peu.
- Els pesos es poden escriure, canviar o esborrar al costat de cada columna de
  retroacció, cosa útil quan les notes enganxades no porten percentatges.
  S'accepten `50`, `50%`, `12,5%`, `0,5` i punts extra com `+2`.
- Els altres valors d'aquestes files (notes màximes com `10,00`) queden fora
  tret que es marqui *Inclou la fila al peu*; aleshores es mostren com una
  fila de peu, sense els percentatges que ja es mostren com a pesos.
- Una columna comptadora de files (`1, 2, 3…`) queda fora de la retroacció
  per defecte.
- Les **columnes identificadores** també queden fora de la retroacció per
  defecte: DNI/NIE, correus electrònics, valors emmascarats (`****0528Q`) i
  columnes de nombres enters grans i únics (claus aleatòries). Una nota les
  enumera, i encara es poden marcar.
- En un full agrupat, cada activitat és una pastilla amb una casella per
  columna i un sol pes. *Inclou a cada activitat* marca o desmarca una
  etiqueta de columna (`intent 2`, `total`…) a totes les activitats alhora,
  per exemple per mostrar només els totals.
- Feu servir **Totes les columnes** per seleccionar o desmarcar totes les
  columnes de retroacció alhora. Un guionet a la casella indica que només
  algunes columnes estan seleccionades. En desmarcar la selecció es conserven
  els pesos introduïts per quan es tornin a seleccionar columnes.

- El commutador **Horitzontal / Vertical** al costat del comentari d'exemple
  fixa l'orientació de la taula de retroacció. Vertical posa una fila per
  columna, que es llegeix millor quan hi ha moltes columnes, amb les notes
  alineades a la dreta. L'opció es recorda al navegador.
  Amb un full agrupat, horitzontal conserva les dues files de capçalera (cada
  activitat ocupa les seves columnes) i vertical es converteix en una
  quadrícula: una fila per activitat, una columna per etiqueta d'intent i el
  resultat al final, en negreta. La nota final (la columna de nota, com
  `TOTAL`) és en negreta en totes dues disposicions, amb columnes agrupades o
  sense. Les activitats amb menys intents mostren un `—` gris a les columnes
  d'intent que no tenen, i una activitat d'una sola columna posa el seu valor
  a la columna de resultat. Les etiquetes d'intent es comparen sense tenir en
  compte majúscules, accents ni espais (`Intent 1` = `intent1`). Si les
  activitats anomenen el resultat de manera diferent (`total`, `nota`), la
  columna de resultat mostra cada nom: `Total / Nota`.
- Amb un full agrupat, *Mostra «—» en lloc de 0* (desactivat per defecte)
  escriu `—` en lloc d'un `0,00` vermell per als intents que un estudiant no
  ha necessitat: els zeros posteriors al seu últim intent qualificat, quan el
  resultat de l'activitat és igual a aquell intent (`10,00 · — · 10,00`). Un
  zero que compta per al resultat (`6,00 · 0,00 · 1,20`), o una activitat
  sense cap nota, es conserva.

Totes les suposicions es poden canviar al pas de revisió.

### Relació d'estudiants

Els noms es comparen com a paraules sense accents ni puntuació, i
`Cognoms, Nom` es reordena com a `Nom Cognoms`, que és com el Moodle escriu el
nom complet. Si les notes inclouen una columna de correu electrònic, primer es
comparen els correus.

- Mateixes paraules → relacionat.
- Totes les paraules del nom més curt apareixen al més llarg (falta el segon
  cognom), o una grafia molt semblant → **probable**: el docent l'ha de
  confirmar abans que s'usi.
- Un nom d'una sola paraula, com en una llista només de cognoms (`Ashraf` /
  `Ashraf, Shahid`), → **probable**, però només si la paraula s'escriu igual i
  és un dels cognoms, mai el nom.
- Dos candidats igual de bons, o un candidat igual de bo per a dues persones
  (`Moreno` per a dos estudiants que es diuen Moreno) → no es relaciona, perquè
  triï el docent.

Els participants sense nota es deixen exactament com estaven. Es ressalten
(*Sense nota*), com les coincidències probables, perquè es revisin fàcilment.

### Què conserva el resultat

El Moodle troba les columnes del full pel text exacte de la capçalera en
l'idioma de l'usuari, de manera que la fila de capçalera no es canvia mai. Es
reconeixen fulls en català, castellà, anglès, gallec, basc, francès,
portuguès, italià i alemany (textos presos dels paquets d'idioma oficials).

- Les notes usen el mateix separador decimal que la nota màxima del full. El
  Moodle les llegeix amb la configuració regional de l'usuari, on `.` pot ser
  un separador de milers.
- Les notes fora de l'interval `0`–màxim no s'escriuen; el Moodle se les
  saltaria sense avisar.
- La retroacció és una taula HTML d'una sola línia amb classes de Bootstrap
  (`table table-sm table-bordered`); el Moodle desa els comentaris importats
  com a HTML. Porta el títol del full, les columnes triades amb els seus pesos
  a les capçaleres i la fila de peu només quan es marca *Inclou la fila al
  peu* (a la quadrícula, els valors del peu apareixen en lletra petita sota
  cada valor).
- El fitxer és UTF-8 i separat per comes, els valors per defecte del
  formulari de pujada del Moodle.

### Pujada al Moodle

*Trameses* → *Puja un full de qualificacions*. Si alguns estudiants ja tenien
nota, marqueu *Permet l'actualització de registres que s'hagin modificat més
recentment a Moodle que al full de càlcul*. El Moodle no pot interpretar dates
localitzades com `dimecres, 7 d’octubre 2026` al full, de manera que sense
aquesta opció considera més recent cada nota existent i se la salta.

## Afegeix notes

Aquesta eina relaciona les notes amb la llista d'estudiants del mateix docent i
copia una o més columnes de notes al porta-retalls, a punt per enganxar-les al
costat d'aquella llista en un full de càlcul.

### Les dues llistes

Totes dues llistes s'enganxen des d'un full de càlcul o es pugen com a CSV,
com les notes finals de l'eina d'omplir. Cada llista recorda l'última opció
triada al navegador (`localStorage`); si l'emmagatzematge està bloquejat,
comença amb l'opció d'enganxar.

Cada pas diu en una línia què espera, amb els detalls a sota de la zona.

1. **Llista principal**: els estudiants del docent, un per fila, amb els noms
   (`Nom Cognoms` o `Cognoms, Nom`) en qualsevol columna, normalment la
   primera o la segona, i qualsevol altra columna (identificadors, notes
   d'exercicis…). Es permeten files de títol a sobre de la capçalera.
2. **Notes per afegir**: normalment el full de qualificacions de la tasca
   baixat del Moodle (*Full de qualificacions*), o qualsevol llista amb almenys
   una columna de noms i una o més columnes de notes. `Qualificació` o
   `Qualificacions` se selecciona per defecte (sense tenir en compte accents ni
   majúscules), i si no hi és, l'última columna amb valors. Feu servir
   **Columnes de notes** al pas de revisió per seleccionar-ne una o més.
   **Totes les columnes** selecciona totes les columnes de notes disponibles o
   les desmarca quan ja estan totes seleccionades. Un guionet indica que només
   algunes estan seleccionades. Cal seleccionar almenys una columna per copiar
   el resultat. El `-` del Moodle compta com a nota que falta.

Els problemes s'avisen tan bon punt hi ha una llista, sense esperar l'altra:

- un error, a sobre de les zones, quan no es troba cap columna de noms o quan
  la llista de notes només té una columna;
- un avís, a sota de les zones, quan la majoria dels «noms» de la llista
  principal són d'una sola paraula (identificadors, grups, només noms de pila),
  o quan una columna de notes seleccionada té valors de text però cap nombre.

Una fila amb un nombre no es pren mai com a capçalera, ni tampoc una capçalera
suposada que coincideixi amb un estudiant de l'altra llista, de manera que
també funcionen les llistes que comencen directament amb un estudiant. El text
enganxat només es divideix per tabulacions, de manera que una sola columna de
`Cognoms, Nom` es manté sencera. La previsualització indica la fila de
capçalera que queda fora del resultat, per si s'hagués pres un estudiant per
capçalera. Les files de capçalera i les columnes de noms també es poden canviar
al pas de revisió.

### Com es relacionen els noms

Fa servir la mateixa relació que l'eina d'omplir: `Nom Cognoms` i
`Cognoms, Nom` són la mateixa persona, s'ignoren accents i puntuació, i
s'accepta que falti un segon nom o un segon cognom. Una paraula que falta
combinada amb una petita diferència d'escriptura (`Garsia, Maria` /
`María García Puig`) també s'accepta quan cada paraula del nom més curt
s'assembla a una paraula del més llarg. També es relaciona una llista només
amb cognoms (`Ashraf`, `Rani`), sempre que cada cognom sigui d'un sol
estudiant.

A diferència de l'eina d'omplir, les coincidències properes (*Semblant*) s'usen
directament; es ressalten, com els estudiants dubtosos (*Dubtós*) i els que
no es troben a les notes (*Sense nota*), perquè es puguin comprovar i canviar.
El `0` que rep un d'aquests estudiants també es ressalta al resultat, perquè
no es confongui amb una nota real. La taula de relacions s'ordena alfabèticament.

- Cada columna seleccionada rep un `0` per a un estudiant que no és a la
  llista de notes. Per als estudiants relacionats, una cel·la buida o `-` es
  converteix en `0` en aquella columna.
- Els estudiants que només apareixen a la llista de notes es mostren en un avís
  amb les seves notes seleccionades i queden fora del resultat.

### Què es copia

Sense capçalera: una fila per cada fila de la llista principal posterior a la
seva capçalera, en el mateix ordre i amb les files buides incloses, de manera
que el resultat quadra en enganxar-lo al costat del primer estudiant. Les files
buides del final, com els peus, queden fora. Les columnes seleccionades
mantenen l'ordre de la llista de notes. Trieu un d'aquests formats.

- **Nom i notes** copia el nom de l'estudiant tal com està escrit a la llista
  principal, seguit de les notes seleccionades.
- **Només les notes** copia només les notes seleccionades.

L'opció es recorda al navegador. Les notes es copien amb coma decimal (`7.25`
passa a ser `7,25`); el text com `NP` es manté tal com està escrit. El text
està separat per tabulacions, que és el que esperen els fulls de càlcul al
porta-retalls; només van entre cometes les cel·les amb una tabulació o un salt
de línia.

## Execució local amb Docker

Construïu-la i executeu-la localment:

```bash
docker build -t gradeskit .
docker run --rm -p 8000:8000 gradeskit
```

L'aplicació s'executa a `http://127.0.0.1:8000`.

## Ús de la CLI

L'eina de combinar qüestionaris també es pot executar des de la línia d'ordres:

```bash
python3 -m gradeskit merge /path/to/CSVFilesFolder
python3 -m gradeskit merge /path/to/CSVFilesFolder 0.8
```

Passar un percentatge activa el mode ponderat. La CLI fa servir la mateixa lògica que l'aplicació web, de manera que totes dues donen els mateixos resultats. Substitueix l'antic script `MoodleGradesMerger.py`.

## Estructura del projecte

- [`app.py`](app.py): aplicació web WSGI sense dependències (només rutes)
- [`templates/index.html`](templates/index.html): marcatge de la pàgina, renderitzat amb `string.Template`
- [`static/`](static/): full d'estils i scripts del navegador per a cada eina
- [`gradeskit/quiz_merge.py`](gradeskit/quiz_merge.py): lectura dels qüestionaris, càlcul de notes i generació del CSV
- [`gradeskit/fill.py`](gradeskit/fill.py): flux de l'eina d'omplir (previsualització i full omplert)
- [`gradeskit/add_grades.py`](gradeskit/add_grades.py): eina d'afegir notes (detecció de llistes, relació i text copiat)
- [`gradeskit/moodle_worksheet.py`](gradeskit/moodle_worksheet.py): capçaleres del full de qualificacions per idioma, lectura i escriptura
- [`gradeskit/grades_sheet.py`](gradeskit/grades_sheet.py): detecció de les files de capçalera, nom, nota, pesos i peu al full del docent
- [`gradeskit/matching.py`](gradeskit/matching.py): relació de noms d'estudiants
- [`gradeskit/feedback_html.py`](gradeskit/feedback_html.py): HTML de la taula de retroacció
- [`gradeskit/tabular.py`](gradeskit/tabular.py): funcions per llegir CSV i el porta-retalls
- [`gradeskit/xlsx.py`](gradeskit/xlsx.py): generador XLSX mínim
- [`gradeskit/build_info.py`](gradeskit/build_info.py): identificació de compilació i versió
- [`gradeskit/__main__.py`](gradeskit/__main__.py): punt d'entrada de la CLI
- [`scripts/`](scripts/): scripts de desplegament i d'identificació de compilació
- [`tests/`](tests/): proves de regressió
- [`Dockerfile`](Dockerfile): imatge de contenidor per a execucions locals i desplegament

## Proves

```bash
python -m unittest discover -s tests
```

## Desplegament amb Docker

El contenidor arrenca el servidor web integrat de Python al port `8000`. L'aplicació només fa servir la biblioteca estàndard expressament, perquè la imatge es pugui construir i desplegar sense instal·lar paquets de Python de tercers.

El contenidor de producció es defineix a `/srv/compose/gradeskit/compose.yml`.
Desplegueu des d'una còpia neta amb:

```bash
scripts/deploy.sh
```

### Identificació de compilació

Cada desplegament mostra quin commit executa, sense necessitat d'una versió
publicada:

- [`scripts/build-env.sh`](scripts/build-env.sh) incrusta a la imatge el SHA
  del commit i l'hora de compilació (també a l'etiqueta
  `org.opencontainers.image.revision`). Rebutja un SHA no vàlid o canvis sense
  confirmar (`ALLOW_DIRTY=1` ho permet).
- [`scripts/update-release-info.sh`](scripts/update-release-info.sh) escriu
  l'última versió publicada a GitHub (amb `gh` a l'amfitrió) a
  `build-meta/release-info.json`, muntat només de lectura al contenidor.
  Desplegar no crea ni incrementa mai una versió. Després de publicar-ne una
  (`gh release create v2.1.0 --generate-notes`), executeu
  `scripts/update-release-info.sh build-meta/release-info.json "$(docker inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' gradeskit-web:local)"`;
  l'aplicació la recull sense recompilar. Si no es pot verificar cap versió,
  no se'n mostra cap.
- `APP_ENV` (`production` o `preview`), `REPO_URL` i `REPO_VISIBILITY` són
  paràmetres d'execució al fitxer compose.
- Tots dos scripts són còpies sense canvis dels scripts canònics
  `app-build-info` v1 (vegeu-ne la capçalera); s'actualitzen tornant-los a
  copiar, no editant-los aquí.

`GET /build-info.json` retorna l'entorn, `build.sha`/`shortSha`/`builtAt` i la
`release` (o `null`). El peu de pàgina mostra `v2.0.0 · 3507843`, o
`Build 3507843` sense versió publicada, `Preview · 3507843` fora de producció,
i `Build unknown` quan la imatge s'ha construït sense `scripts/deploy.sh` (per
exemple, amb un `docker build` simple). Amb `REPO_VISIBILITY=private` només
mostra la versió.

## Llicència

Aquest projecte té llicència `AGPL-3.0-only`. Vegeu [LICENSE](LICENSE).
