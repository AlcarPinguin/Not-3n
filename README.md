# Not-3n

Notenverwaltung als Web-App fürs iPad. Alle Schülerdaten liegen verschlüsselt nur auf dem Gerät.

## Veröffentlichen
Inhalt von `dist/` auf einen beliebigen Webspace mit **https** legen (auch in einen Unterordner). Der Server liefert nur Programmdateien, er bekommt nie Schülerdaten.
Die Adresse danach nicht mehr ändern: Der Speicher auf dem iPad hängt an ihr. Bei einem Umzug vorher eine Sicherung erstellen und in der neuen App einspielen.

Mit GitHub Pages: `npm run pages` legt den Build in `docs/`. Einstellung: Settings, Pages, „Deploy from a branch“, `main`, `/docs`.

## Auf dem iPad installieren
Adresse in Safari öffnen, Teilen, „Zum Home-Bildschirm“, dann vom Home-Bildschirm starten und einen Code festlegen.

## Update
`version` in `package.json` erhöhen, oben in `CHANGELOG.md` einen Eintrag mit derselben Version ergänzen (sonst bricht der Build ab; die App zeigt ihn nach dem Update), `npm run build`, neu hochladen (bei GitHub Pages `npm run pages` und `docs/` übertragen). Das iPad lädt die neue Version im Hintergrund und fragt vor dem Wechsel.
Ändert sich das Datenformat, `SCHEMA` in `src/lib/model.ts` erhöhen und die Umwandlung in `migrate` ergänzen.

## Entwickeln
`npm install`, `npm run dev`, `npm test`. `npm run demo` baut eine Vorschau mit erfundenen Namen, die nichts speichert.
`node tests/webkit.mjs` simuliert iPad und iPhone mit WebKit (Linux, Pakete stehen in der Datei). `node tests/e2e.mjs`, `node tests/sync.mjs` und `node tests/plan.mjs` prüfen den fertigen Build in Chromium. `scripts/` erzeugt Schriften und Symbole.

`node scripts/beispiel.mjs datei.json` erzeugt eine große Beispielsicherung mit erfundenen Namen (Code „Kreide und Tafel“), `node tests/beispiel.mjs datei.json` prüft sie.

## Stundenplan
Einstellungen, „Stundenplan bearbeiten“. Zu jeder Stunde im Plan entsteht an ihrem Tag eine Spalte, auch rückwirkend ab „Plan gilt ab“. Nie für die Zukunft.
- Eine leere geplante Stunde zählt in keiner Statistik, bis etwas eingetragen oder „Alle anwesend“ getippt wird. „Entfällt“ nimmt sie ganz heraus.
- Bundesweite Feiertage werden berechnet, Ferien für NRW gelten automatisch (bis Sommer 2028, abschaltbar, Liste `NRW` in `src/lib/plan.ts`). Bewegliche Ferientage trägt man selbst ein.
- Voreingestellte Zeiten: `RASTER` in `src/lib/plan.ts`.

## Mehrere Geräte
Einstellungen, „Geräte abgleichen“. Eine verschlüsselte Datei mit eigenem Passwort liegt an einem frei gewählten Ort, etwa in iCloud Drive. `src/lib/merge.ts` führt die Stände zusammen (je Wert gilt die spätere Änderung, Löschen wirkt überall). Kein eigener Server.
- iPhone, iPad, Safari, Firefox: Datei öffnen, danach neu speichern. Diese Browser geben einer Web-App keinen dauerhaften Dateizugriff.
- Chrome und Edge am Computer: Datei einmal verbinden, danach genügt ein Knopf. Beim Öffnen gleicht die App selbst ab, solange der Browser den Zugriff erlaubt.
- Das Passwort merkt sich jedes Gerät in seinem verschlüsselten Speicher. Es steht in keiner Datei.

## Sicherheit
- AES-256-GCM, Schlüssel aus Code oder Passwort mit PBKDF2 (600.000 Runden). Codes ab 8, Dateipasswörter ab 10 Zeichen, nicht nur Ziffern. Vergessene Codes lassen sich nicht zurücksetzen.
- Die CSP erlaubt nur eigene Dateien. Eingelesene Dateien werden vor dem Übernehmen geprüft. CSV-Ausgaben enthalten keine Formeln.
- `node tests/security.mjs` prüft das am fertigen Build.
- Alle Seiten unter derselben github.io-Adresse teilen sich den Browserspeicher. Dort keine fremden Seiten betreiben.

## Kommentare zu Noten
Kriterien und Formulierungen stehen in `src/lib/reasons.ts`, angelehnt an § 6 APO-S I und § 48 SchulG NRW. Sie erscheinen nur im Detailbericht und in den CSV-Dateien für die Lehrkraft, nicht im Beratungs- oder Rückmeldebogen.

## Berechnung
- Stundennoten ++, +, o, −, −− zählen 1 bis 5. Einträge bei Abwesenheit zählen nicht.
- Quartal: Mittel der Stundennoten und gewichtetes Mittel der Arbeiten, zusammen nach Kursgewichtung (Voreinstellung 50/50). Fehlt ein Teil, zählt der andere allein.
- Halbjahr: Mittel der beiden Quartale oder alle Einzelnoten zusammen, je Kurs wählbar. Schuljahr: Mittel der Halbjahre. Festgelegte Noten gehen vor.
- Fehlzeiten und Material beeinflussen keine Note.

Schrift: Atkinson Hyperlegible Next, SIL OFL 1.1.
