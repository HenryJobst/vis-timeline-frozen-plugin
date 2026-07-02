# vis-timeline + Vue: CSS-Strategie und robuste Tages-Hervorhebung

Erkenntnisse aus diesem Demo-Projekt und einem gescheiterten Transfer der
Wochenend-/Feiertags-Hervorhebung in ein anderes Projekt (Juli 2026).

## 1. `:deep()` matcht imperativ erzeugtes vis-timeline-DOM sehr wohl

Vue kompiliert scoped Selektoren so:

- `.foo` (scoped) → `.foo[data-v-xxx]` — Scope-Attribut am **Ziel-Element**
  → matcht imperativ erzeugtes DOM tatsächlich **nicht**
- `:deep(.foo)` → `[data-v-xxx] .foo` — Scope-Attribut am **Vorfahren**
  → das Ziel-Element braucht **kein** `data-v`-Attribut

Da vis-timeline sein DOM *innerhalb* des Container-Divs erzeugt (das als
Template-Element das Scope-Attribut trägt), matcht `:deep(.vis-item)`
einwandfrei. Nachweisbar im Build dieses Projekts:

```css
[data-v-1aba7bbb] .vis-item.vis-background.bg-weekend { pointer-events: none; background: #eceef1 }
```

**Die verbreitete Diagnose „imperatives DOM → keine `data-v`-Attribute →
`:deep()` matcht nie → unscoped `<style>` nötig" ist ein Fehlschluss.**

`:deep()` scheitert nur, wenn das Ziel-DOM **außerhalb** des
Komponenten-Teilbaums hängt — z. B. an `document.body` (Drag-Ghosts,
Tooltips, Teleport/Modals). Dafür einen unscoped `<style>`-Block verwenden;
so ist es in `src/App.vue` für `.drag-ghost` gelöst.

**Bei Transfer in ein anderes Projekt:** zuerst prüfen, *wo* der
Timeline-Container relativ zur Style-tragenden Komponente hängt, statt
pauschal auf unscoped umzustellen. Unscoped ist für Third-Party-DOM zwar
legitim (robuster gegen Refactorings), aber nicht notwendig.

## 2. Nicht auf `vis-saturday`-/`vis-samstag`-Klassen bauen

Die von vis-timeline generierten Wochentags-Klassen sind unzuverlässig:

- Sie existieren nur an Achsen-Zellen und Grid-Linien, **nicht** im
  Content-Bereich.
- Sie existieren nur bei Tages-/Weekday-Zoomskala — bei Stunden-, Wochen-
  oder Monatsskala verschwinden sie.
- Der Klassenname hängt an der Moment-Locale — in diesem Projekt kamen
  trotz `locale: 'de'` englische Namen (`vis-saturday`, `vis-october`).

### Robuste Lösung (Referenz-Implementierung in diesem Repo)

1. **Wochenenden + Feiertage als `type: 'background'`-Items** ohne Gruppe
   ins gemeinsame DataSet — volle Höhe, erscheinen in beiden Timelines
   (DataView-Filter müssen `item.type === 'background'` durchlassen).
2. **`pointer-events: none`** auf den Background-Items — sonst bricht das
   custom Drag&Drop, das mit `elementFromPoint()` arbeitet.
3. **Achsen-Legende per DOM-Dekoration** nach jedem `changed`-Event:
   Zelle → Datum **positionsbasiert** über `timeline.getWindow()` +
   `getBoundingClientRect()` mappen (locale- und zoom-unabhängig).
   Feiertag gewinnt über Wochenende; Zellen breiter als 3 Tage
   (Wochen-/Monatsskala) nicht einfärben — Teilfärbung wäre irreführend.
4. Feiertagsname als `title`-Tooltip nur an der Achsen-Zelle setzen;
   recycelte Zellen-DOMs vor jeder Dekoration zurücksetzen
   (`classList.remove` + `removeAttribute('title')`).

Code: `src/App.vue` (`decorateAxisLegend`, Band-Erzeugung) und
`src/holidays.ts` (Feiertage/Wochenenden). Commits: `f4552bf`, `8014482`.
