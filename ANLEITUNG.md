# Rhythmicca – Einrichtung

Rhythmicca ist eine Web-App (PWA). Sie läuft im Browser und lässt sich auf Android und am PC
wie eine normale App installieren. Alle Daten liegen auf deinem Gerät. Wenn du willst,
gleicht dein Google-Konto sie zwischen den Geräten ab.

Die Einrichtung hat drei Teile. Du machst sie nur einmal, zusammen etwa 20–30 Minuten:

1. **App veröffentlichen** über GitHub Pages, damit sie eine Web-Adresse hat
2. **Google verbinden** für Sync und Kalender (optional, aber empfohlen)
3. **Installieren** auf Handy und PC

---

## 1. App auf GitHub Pages veröffentlichen

1. Auf <https://github.com/new> ein neues Repository anlegen, z. B. `rhythmus`.
   - Sichtbarkeit: **Public**. Kostenloses GitHub Pages geht nur mit öffentlichen Repos.
     Im Repo liegt nur der Programmcode, **keine deiner Daten**.
2. Alle Dateien dieses Ordners hochladen. Entweder auf der Repo-Seite unter
   „uploading an existing file“ per Drag & Drop oder per Git:
   ```
   git init
   git add .
   git commit -m "Rhythmicca"
   git branch -M main
   git remote add origin https://github.com/TofyouSencha/Rythmicca.git
   git push -u origin main
   ```
3. Im Repo: **Settings → Pages → Build and deployment → Source: „Deploy from a branch“**,
   Branch `main`, Ordner `/ (root)`, **Save**.
4. Nach etwa 1 Minute ist die App erreichbar unter
   `https://tofyousencha.github.io/Rythmicca/`

Die App funktioniert ab jetzt schon, nur noch ohne Google. Wochen kannst du dann als
`.ics`-Datei exportieren und in jeden Kalender importieren.

## 2. Google verbinden (Sync + Kalender)

Google verlangt, dass jede App, die auf Kalender oder Drive zugreift, eine eigene
„Client-ID“ hat. Die legst du einmalig kostenlos an.

1. Öffne <https://console.cloud.google.com/> und melde dich mit deinem Google-Konto an.
2. Oben links **Projekt auswählen → Neues Projekt**, Name z. B. `Rhythmicca`, **Erstellen**.
3. **APIs aktivieren:** Menü → *APIs & Dienste → Bibliothek*
   - „**Google Calendar API**“ suchen → **Aktivieren**
   - „**Google Drive API**“ suchen → **Aktivieren**
4. **OAuth-Zustimmungsbildschirm** (*APIs & Dienste → OAuth-Zustimmungsbildschirm*, heißt
   teils auch „Google Auth Platform“):
   - Nutzertyp **Extern**, App-Name `Rhythmicca`, deine E-Mail als Support- und Entwickler-Kontakt
   - Unter **Zielgruppe / Testnutzer** deine eigene Google-Adresse hinzufügen
   - Unter **Branding** die Startseite `https://tofyousencha.github.io/Rythmicca/` und die
     Datenschutzerklärung `https://tofyousencha.github.io/Rythmicca/datenschutz.html` eintragen.
   - Danach unter **Zielgruppe** auf **App veröffentlichen** tippen, damit der Status
     **„In Produktion“** ist. Im Status „Test“ verlangt Google jede Woche eine neue Zustimmung,
     dann klappt das automatische Anmelden nur sechs Tage lang. Bei weniger als 100 Nutzern
     prüft Google nichts, die App bleibt trotzdem nur für dich da.
5. **Client-ID erstellen:** *APIs & Dienste → Anmeldedaten → Anmeldedaten erstellen →
   OAuth-Client-ID*
   - Anwendungstyp: **Webanwendung**
   - **Autorisierte JavaScript-Quellen** hinzufügen:
     - `https://tofyousencha.github.io`
     - `http://localhost:8765` (nur für lokales Testen)
   - **Erstellen** und die **Client-ID** kopieren (endet auf `.apps.googleusercontent.com`)
6. In der Datei **`config.js`** eintragen:
   ```js
   export const GOOGLE_CLIENT_ID = '123456-abc.apps.googleusercontent.com';
   ```
   Danach die geänderte Datei wieder zu GitHub hochladen.
7. In der App: **Einstellungen → Mit Google verbinden**.
   Google zeigt einen Hinweis „Google hat diese App nicht überprüft“. Das ist normal, denn es
   ist deine eigene App. Klicke auf **Weiter** und erlaube beide Berechtigungen.

**Was die App darf:** nur einen versteckten App-Ordner in deinem Drive (für den Sync) und
nur Kalender, die sie selbst anlegt (den Kalender „Rhythmicca“). Deine anderen Kalender und
Dateien kann sie weder sehen noch ändern.

**Gut zu wissen:** Aus Sicherheitsgründen gilt eine Google-Anmeldung im Browser eine Stunde.
Ist sie abgelaufen, erneuert die App sie von selbst, ohne dass du etwas tun musst und ohne
dass du darauf wartest: Das läuft unsichtbar nebenher. Lässt dein Browser das nicht zu (zum Beispiel,
weil Drittanbieter-Cookies gesperrt sind), holt die App es nach, wenn du sie verlässt. Die Adresse deines Google-Kontos bleibt dafür auf dem Gerät gespeichert, damit Google
weiß, wer sich anmeldet. Abschalten kannst du das unter Einstellungen → Google → „Automatisch
angemeldet bleiben“ (pro Gerät). Klappt es einmal nicht, zeigt die Wolke oben ein orangefarbenes
Symbol; ein Tipp darauf, und es geht weiter. Deine Daten sind auch ohne Anmeldung immer lokal da.

## 3. Installieren

- **Android (Chrome):** App-Adresse öffnen → Menü ⋮ → **„App installieren“** bzw.
  „Zum Startbildschirm hinzufügen“.
- **PC (Chrome oder Edge):** App-Adresse öffnen → Installieren-Symbol rechts in der
  Adressleiste (Bildschirm mit Pfeil) → **Installieren**.

Melde dich auf beiden Geräten in der App mit demselben Google-Konto an, dann sind die
Daten überall gleich.

---

## So benutzt du Rhythmicca

1. **Woche → Schichten**: pro Tag Früh, Spät, Frei, Urlaub oder Krank antippen, Zeiten anpassen.
   Zuletzt benutzte Zeiten stehen als Schnellauswahl bereit, und „Wie letzte Woche“ kopiert
   die Vorwoche.
2. **Plan vorschlagen**: Die App plant zuerst den Schlaf (so konstant wie möglich), dann
   Fertigmachen, Anfahrt mit Puffer und Heimweg, dann deine Gewohnheiten und zuletzt die
   Aufgaben (wichtige zuerst, vor ihrer Deadline).
3. **Anpassen**: Block antippen, dann Tag, Uhrzeit oder Dauer ändern. Angepasste Blöcke bleiben
   beim „Neu vorschlagen“ an ihrem Platz. Nicht geschaffte Aufgaben bekommen dabei einen neuen.
4. **In Google Kalender übernehmen**: schreibt alles in den Kalender „Rhythmicca“, mit
   Erinnerungen für Gewohnheiten, Aufgaben und das Abschalten. Was übertragen wird, stellst
   du in den Einstellungen ein.
5. **Heute**: Fokus des Tages, Abendplan (Abschalten, Schlafen, Wecker) und Tagesablauf.
   Nach einer Gewohnheit ein Tipp auf 😊, 😐 oder 😕. Abends Stimmung und Energie eintragen,
   morgens kurz den Schlaf bewerten.
6. **Rückblick**: Woche oder Monat, also Stimmung, Gewohnheiten, Schlafkonstanz und was dir
   guttut. Unter „Was gut lief“ stehen nur die drei schönsten Dinge des Zeitraums, die App sucht
   sie selbst aus. „So läuft's mit den Gewohnheiten“ zeigt, wie fest jede Gewohnheit in den letzten
   12 Wochen saß, der Punkt rechts ist der Stand heute. Das kleine **?** an der Kachel erklärt es.
   Wie sehr deine Schlafenszeit schwankt, steht oben rechts bei „Schlafenszeiten“. Mit der Zeit
   erkennt die App Muster, z. B. dass dir Sport an Spätschicht-Tagen am besten tut, und plant entsprechend.
   Die App nennt dabei nur, was gelungen ist, nie, was ausgefallen ist.

## Extras

- **Schichtplan aus Screenshot:** Einmalig in den Einstellungen einen kostenlosen Gemini-Schlüssel
  von <https://aistudio.google.com/apikey> eintragen (pro Gerät). Dann in **Woche** auf
  „Aus Screenshot“ tippen. Auf dem Handy geht es auch direkt: Screenshot → Teilen → Rhythmicca.
  Tage ohne Eintrag zwischen erkannten Tagen werden als frei übernommen. Du prüfst alles vor dem Übernehmen.
  Übernommen werden alle Wochen im Bild ab heute, vergangene Tage bleiben, wie sie sind.
  Hat ein alter Import falsche freie Tage hinterlassen, findet und repariert sie Einstellungen →
  Schichtplan aus Screenshot → „Eingetragene Schichten prüfen“.
- **Duschen nach dem Sport:** Gewohnheiten → Sport → „Duschen danach“ (volle Einheit / Mini-Version).
  Pro Termin lässt es sich auch einzeln an- und abwählen.
- **Ausweichzeit:** Gewohnheiten → z. B. Sport → „Passt es da nicht, dann lieber …“: direkt nach der
  Arbeit, abends oder spät abends. Wird genutzt, wenn die Wunschzeit an einem Tag zu knapp ist.
- **Einzelne Termine:** In **Woche** bei „Termine“ auf **+ Termin** tippen, z. B. für eine Verabredung.
  Tag, Beginn und Ende eintragen und wählen, wie viel Zeit davor und danach frei bleiben soll (Weg,
  Fertigmachen). Die App plant die betroffenen Tage sofort neu, der Rest der Woche bleibt stehen.
  Wird es spät, rückt auch die Schlafenszeit nach hinten. Der Termin landet mit im Google Kalender.
  Ist ein Termin vorbei, steht er durchgestrichen am Ende der Liste. Eine Serie rutscht dorthin, wenn
  ihr letzter Termin der Woche vorbei ist.
- **Termine, die sich wiederholen:** Im selben Fenster unter „Wiederholen“ wählen: jeden Tag, jede Woche
  oder alle 2 bis 4 Wochen an bestimmten Tagen, auf Wunsch mit letztem Tag. Arbeitest du zu der Zeit oder bist
  unterwegs, fällt der Termin an dem Tag aus. Das steht unter „Termine“ und lässt sich mit einem Schalter ändern.
  Tippst du im Plan auf einen einzelnen Tag, kannst du nur diesen ändern oder auslassen. Änderungen an der
  ganzen Serie gelten ab jetzt, Vergangenes bleibt stehen.
- **Gewohnheit wird Termin:** Gewohnheiten → z. B. Essen (mit fester Uhrzeit) → „Als Termin führen“. Sie
  verschwindet aus den Gewohnheiten und steht mit denselben Tagen und Zeiten bei den Terminen.
- **Doppelte Gewohnheiten:** Hast du dieselbe Gewohnheit auf Handy und PC je einmal angelegt, führt die App sie
  beim Abgleich zusammen. Unterscheiden sie sich, fragt sie unter **Gewohnheiten** nach. Haken und Feedback
  von beiden bleiben erhalten.
- **Feste Uhrzeiten:** Gewohnheiten → Neu (oder bearbeiten) → „Wann am liebsten?“ → **Feste Uhrzeit**.
  Uhrzeit und Dauer einstellen, dann im **Monatskalender** die Tage antippen. Wer ein Muster will,
  wählt bei „Wiederholen“ z. B. „Alle 2 Wochen“ plus Wochentage – einzelne Tage lassen sich im
  Kalender trotzdem auslassen (gestrichelt) oder dazunehmen. Der Termin wird sofort in die
  vorhandenen Wochenpläne eingetragen. Liegt Arbeit oder Schlaf darauf, pausiert er an dem Tag –
  das steht in der Woche unter „Hinweise“.
- **Aufgaben mit Deadline:** Jede Aufgabe steht nur einmal im Plan und nie nach ihrer Deadline. Trägst du die
  Deadline später ein oder ziehst sie vor, rückt die Aufgabe von selbst auf einen Platz davor.
- **Datum eintippen:** Tag, Monat, Jahr, z. B. 24.12.2026. „24.12.“ reicht auch, die Punkte setzen sich von selbst.
- **Mehreres vor dem Schlafen:** Zum Beispiel erst schreiben, dann lesen. Einstellungen → Schlaf → „Mehrere Gewohnheiten
  vor dem Schlafen nacheinander“. Ausgeschaltet kommt pro Abend nur eine davon in den Plan.
- **Schlafstunden:** In **Woche** steht bei jeder Nacht unter der Schlafenszeit, wie viele Stunden Schlaf geplant sind.
- **Später ins Bett als geplant?** Tippe in **Woche** auf den Schlaf der Nacht (in der Liste: „Ins Bett um …“) und
  trag ein, wann du wirklich ins Bett gegangen bist. „Wie geplant“ nimmt es wieder zurück.
- **Vergangenes ist grau:** In **Woche** und im Tagesablauf auf **Heute** wird alles grau, sobald es vorbei ist.
  Farbig bleibt, was noch kommt.
- **Verschieben per Ziehen:** In **Woche** Gewohnheiten und Aufgaben mit der Maus ziehen – auch auf
  einen anderen Tag. Auf dem Handy oben „Raster“ wählen, den Eintrag kurz gedrückt halten und ziehen.
  Verschobene Einträge sind gesperrt 🔒 und bleiben bei „Neu vorschlagen“ stehen.
- **Danebengetippt?** Schließt sich ein Fenster, bevor du gespeichert hast, merkt sich die App deine
  Eingaben. Öffne es noch einmal und tippe oben auf **Wiederherstellen**. (Pro Gerät, 7 Tage lang.)
- **Blumen pflanzen:** Hakst du eine Gewohnheit oder Aufgabe ab, suchst du dir eine von zehn Blumen aus. Sie wächst auf
  „Heute“ in der Landschaft unter Sonne und Mond. Ganz unten in **Woche** stehen alle Pflanzen der Woche zusammen,
  beim Zurückblättern auch die früherer Wochen. Ohne Auswahl steht dort eine kleine Knospe. Tippe eine Blume an,
  um zu sehen, wofür sie steht, oder um sie zu ändern. Nimmst du das Häkchen zurück, verschwindet die Blume.
- **Deine Pflanzen:** Im **Rückblick** zeigt eine Kachel, was du in der Woche oder im Monat gepflanzt hast und wie oft.
- **Nur die Mini-Version geschafft?** Stell im Fenster nach dem Abhaken auf „Mini-Version“. Dann suchst du dir statt
  einer Blume einen Glücksklee, einen Fliegenpilz oder eine Heidelbeere aus. Für die Woche und die Stärke zählt sie
  genauso wie die volle Einheit. Ändern kannst du das später, indem du die Pflanze antippst.
- **Aufgaben aufteilen:** Beim Anlegen oder Bearbeiten einer Aufgabe auf **In kleine Schritte aufteilen** tippen und je
  Zeile einen Schritt schreiben. Die Schritte stehen gleich zum Abhaken unter der Aufgabe. Ein Tipp auf die Zahl, zum Beispiel **1/4**, klappt sie zu und wieder auf.
  Für jeden Schritt wächst sofort ein Gras, ohne Nachfrage. Mit dem letzten ist die ganze Aufgabe geschafft.
- **Bäume:** Für eine **große** Aufgabe, also eine wichtige oder eine mit mindestens zwei Schritten, pflanzt du einen Baum: Eiche, Birke oder Fichte. Noch einen gibt es, wenn
  in einer Woche jede geplante Gewohnheit abgehakt ist. Er steht in der Wochenwiese.
- **Spiel (nur in der Beta):** Alles Abgehakte der letzten 14 Tage und alles Neue liegt als Pflanze in einem Korb. Wähle eine
  aus und tippe auf ein Feld der kargen Insel. Der Boden wird grün, und nach und nach kehren acht Tiere zurück. In der Liste
  „Tiere“ sind sie zuerst nur Umrisse. Tippe ein Tier auf der Insel an, dann ist es entdeckt und bekommt Farbe. Ein Tipp in
  der Liste öffnet danach seinen Steckbrief. Tippe eine Pflanze an, um zu sehen, wofür sie steht, oder um sie umzupflanzen.
  Nimmst du ein Häkchen zurück, verschwindet die Pflanze, die Tiere bleiben. Ist gut ein Drittel der Felder bewachsen, gibt es
  **neues Land**: 5 × 5 Felder, und du wählst, wo sie anliegen. Wird die Insel breiter als der Bildschirm, zieh sie zur Seite.
  Der Himmel zeigt Sonne, Mond und Wetter wie auf „Heute“. Den **Hintergrund** wechselt der Knopf oben rechts im Bild. In **Woche** steht die Insel dort, wo sonst die Wiese ist. Ausschalten: Einstellungen → Darstellung.
  **Daten neu holen** ganz oben füllt den Korb mit dem, was du in der Hauptversion abgehakt hast. Die Insel bleibt stehen.
- **Wetter:** Der Himmel auf „Heute“ zeigt Wolken, Regen, Schnee oder Gewitter an deinem Ort. Dafür muss unter
  Einstellungen → Ort für Himmel und Wetter ein Ort stehen. Die Daten kommen von Open-Meteo, das dabei nur den
  auf etwa 10 km gerundeten Ort erfährt. Dort lässt sich das Wetter auch ausschalten.
- **Spontan geschafft:** Etwas war nicht eingeplant, und du hast es trotzdem gemacht? Unter „Gewohnheiten heute“ auf
  **Spontan geschafft** tippen und aussuchen, was es war. Danach wählst du wie beim Abhaken volle Einheit oder
  Mini-Version, Pflanze und Gefühl; die Uhrzeit lässt sich ändern. Steht die Gewohnheit heute noch im Plan, wird
  dieser Eintrag abgehakt. Ist sie dadurch einmal öfter dabei als gewünscht, kannst du das nächste Mal streichen.
  Unter „Etwas anderes“ trägst du ein, was keine Gewohnheit ist. Haken weg entfernt den Eintrag wieder.
- **Rest des Tages neu ordnen:** Hast du etwas verpasst oder bist spät dran, zeigt „Heute“ unter
  „Jetzt“ den Knopf **Rest des Tages neu ordnen**. Die App schlägt vor, was heute noch passt und
  was nicht mehr. Schicht, Termine, feste Uhrzeiten und Schlaf bleiben dabei, wie sie sind. Passt
  etwas nicht, kommt erst die Mini-Version, dann fällt es weg. Mit **Nicht heute** und **Doch heute**
  änderst du den Vorschlag, mit **So übernehmen** gilt er. Bist du gerade mitten in etwas, sag es mit
  dem Schalter oben, dann rückt es nicht nach hinten.
- **Schnell eintragen:** Der runde Plus-Knopf unten rechts öffnet ein kleines Menü: neue Aufgabe,
  neuer Termin oder Spontan geschafft. Eine neue Aufgabe kommt auf Wunsch gleich in die nächste
  freie Lücke. Gefällt dir der Knopf nicht, schalte ihn unter Einstellungen → Darstellung →
  „Plus-Knopf zum schnellen Eintragen“ aus.
- **Koffein-Widget:** Unter „Heute“ → Kacheln anordnen → „Weitere Widgets“ einschalten. Es zeigt, bis wann an
  diesem Tag noch Koffein möglich ist, gerechnet ab deiner geplanten Schlafenszeit – bei Spätschicht also später.
  Drei Mengen (klein, mittel, groß) und zwei Modi: „Vorsichtig“ folgt einer Metaanalyse, „Locker“ neueren
  Einzelexperimenten. Richtwerte aus Studien an gesunden Erwachsenen, keine Gesundheitsberatung.
- **Kacheln anordnen und ausblenden:** In jeder Ansicht oben rechts auf das Kachel-Symbol tippen. Am Griff ziehen oder
  mit den Pfeilen verschieben, mit dem Auge ausblenden. Ausgeblendetes steht darunter und kommt mit einem Tipp an
  seinen Platz zurück, ebenso Zusatz-Widgets. Handy und PC merken sich je eine eigene Anordnung. Eine ausgeblendete
  Gewohnheit wird weiter eingeplant; soll sie ruhen, stelle sie auf pausiert.
- **Tagesform:** Hast du schlecht oder kurz geschlafen, schlägt „Heute“ nach der Schlaf-Frage vor, es ruhiger
  anzugehen, und bietet die kleine Version einer Gewohnheit an. Verglichen wird mit deinem eigenen Durchschnitt.
  Das ist nur ein Vorschlag, mit dem X blendest du ihn für den Tag aus.
- **Gewohnheit abhaken:** Ein Tipp auf den Kreis genügt, sie wird durchgestrichen. Das Gefühl und eine Notiz
  sind freiwillig. Noch ein Tipp auf den Kreis nimmt das Häkchen zurück.
- **In der Woche abhaken:** Tippe eine Gewohnheit, eine Aufgabe oder einen Termin an und dann auf **Geschafft**. Danach
  suchst du die Pflanze aus. Zeit, Entfernen und Google Kalender stehen darunter wie bisher.
- **Gewohnheit nachtragen:** Gestern geschafft, aber nicht abgehakt? Tippe sie in **Woche** an, oder im **Rückblick**
  (Woche) auf den Punkt des Tages. Version, Pflanze, Gefühl und Notiz gibt es wie sonst auch. Die Pflanze gehört zu
  dem Tag, an dem du es gemacht hast: Sie steht auf der Wiese unter „Woche“, nicht auf „Heute“.
- **Nach der Arbeit:** Unter Einstellungen → Schlaf → „Zeit zwischen Arbeit und Schlaf“ legst du fest, wie viel
  Zeit du nach einer Schicht mindestens bis zum Schlafen brauchst, der Heimweg zählt mit. Schon geplante Wochen
  passen sich sofort an. Geht es dadurch später ins Bett, bleibt die zusätzliche Zeit frei.
- **Nach Mitternacht:** Der Tag wechselt erst um 4 Uhr. Kommst du spät von der Schicht, zeigt „Heute“ noch
  den alten Tag, und Stimmung, Notiz und Häkchen landen beim richtigen Datum.
- **Aufgabentafel:** „Heute“ zeigt deine wichtigen Aufgaben groß und die weniger wichtigen klein darunter.
  Mit dem Stern stufst du eine Aufgabe hoch oder herunter, mit dem Kreis hakst du sie ab.
- **Urlaub und Krankheit:** In **Woche** den Tag antippen (oder auf „Heute“ oben die Schicht), dann
  **Urlaub** oder **Krank** wählen, auf Wunsch gleich für mehrere Tage. Der Plan passt sich sofort an. An
  Krankheitstagen ruht alles, im Urlaub bestimmst du unter Einstellungen → Tagesgestaltung, ob Gewohnheiten
  und Aufgaben weiter eingeplant werden. Ruhetage zählen nicht als verpasst, die Wochenziele werden kleiner.
- **Stärke einer Gewohnheit:** Unter **Gewohnheiten** und im **Rückblick** wächst jede Gewohnheit als kleine
  Pflanze, mit dem Verlauf der letzten 12 Wochen. Ein verpasster Tag kostet kaum etwas.
- **Ruhiger Timer:** Tippe bei einer Gewohnheit von heute auf die kleine Uhr. Ein Ring füllt sich langsam, am
  Ende kommt ein leiser Ton (abschaltbar). Der Ton kommt nur, solange die App offen ist.
- **Sonne und Mond:** Auf „Heute“ zeigt der kleine Himmel neben Schlafen und Wecker, wo Sonne oder Mond
  gerade stehen, mit Auf- und Untergang. Ist der Mond noch nicht aufgegangen, steht darunter, wann er kommt. Deinen Ort stellst du unter Einstellungen → Ort für Sonne und Mond
  ein, sonst schätzt die App ihn aus der Zeitzone. Regnet es dort gerade, bilden sich auf der Wiese Pfützen. In ihnen
  spiegeln sich deine Pflanzen, die Sonne und der Mond. Nach dem Regen trocknen sie in zwei Stunden.
- **Sternschnuppen:** Vor den besten Nächten des Jahres (meist im Januar, August und Dezember) steht auf „Heute“ und
  abends in der Woche ein Hinweis mit der besten Uhrzeit. Im Google Kalender erinnert ein Eintrag daran. Abschalten:
  Einstellungen → Ort für Himmel und Wetter, oder nur die Erinnerung unter Einstellungen → Google Kalender.
- **Uhrzeitformat:** Einstellungen → Darstellung: 24 Stunden (17:30) oder 12 Stunden (5:30 PM).
- **Symbole:** Einstellungen → Symbole antippen, die Auswahl klappt auf: z. B. 🚌 statt 🚗 für die Anfahrt.
  Alle Karten in den Einstellungen sind zugeklappt und öffnen sich auf Tipp auf die Überschrift.
- **Nur Wichtiges im Google Kalender:** Unter Einstellungen → Google Kalender wählst du je Art, was übertragen wird,
  zum Beispiel keine Wege und kein Duschen. Unter „Einzeln auswählen“ geht das auch für jede Gewohnheit, jede Aufgabe
  und jeden Termin, in beide Richtungen: Gewohnheiten aus, nur Sport an. Denselben Schalter findest du im Fenster des
  Eintrags. Was du abwählst, verschwindet ab dieser Woche aus dem Google Kalender und bleibt in Rhythmicca.
- **Kalenderfarben:** Einstellungen → Google Kalender. Gewohnheiten haben ihre Farbe im
  jeweiligen Gewohnheiten-Editor.
- **Widget:** Das Listen-Widget „Termine“ der Google-Kalender-App zeigt den Kalender „Rhythmicca“.
  Anleitung in den Einstellungen unter „Widget für den Startbildschirm“.

## Beta zum Ausprobieren

Unter **https://tofyousencha.github.io/Rythmicca/beta/** läuft eine Testversion, z. B. für neue Farben
und Themes. Sie trägt oben eine Leiste „Beta“ und ist von der echten App getrennt:

- Beim ersten Öffnen holt sie sich eine **Kopie** deiner Daten. Was du in der Beta änderst, bleibt dort.
  „Daten neu holen“ in der Leiste übernimmt noch einmal den aktuellen Stand der App.
- Sie spricht nicht mit Google: kein Abgleich, keine Einträge im Kalender.
- Ihr Code liegt im Zweig `beta` des Repositorys. Gefällt dir dort etwas, kommt es in die echte App (`main`).

**Einmal einrichten:** Auf GitHub im Repository **Settings → Pages → Build and deployment → Source**
von „Deploy from a branch“ auf **„GitHub Actions“** stellen. Ab dann veröffentlicht der Ablauf
„Seite veröffentlichen“ (`.github/workflows/pages.yml`) bei jedem Hochladen die App und darunter die Beta.

## Für später

- **Updates einspielen:** Dateien bei GitHub ersetzen und vorher einmal
  `node tests/version.test.mjs --write` aufrufen. Das setzt in `sw.js` die `VERSION` und in
  `index.html` die Prüfsumme der Schutzregel. Die Geräte laden die neue
  Version beim nächsten Öffnen im Hintergrund, und die App startet danach einmal neu.
- **Blumen und Bäume austauschen:** Im Ordner `flowers` liegt je Pflanze ein Bild, z. B. `tulpe.png`. Ersetze es unter demselben
  Namen, dann sehen auch die schon gepflanzten Blumen neu aus. Das Bild muss ein quadratisches PNG mit höchstens
  32 x 32 Pixeln (Bäume 48 x 48, Mini-Pflanzen und Gräser 24 x 24) und durchsichtigem Hintergrund sein, der Stiel steht unten in der Mitte. Für eine neue Blume kommt
  in `flowers/flowers.js` eine Zeile dazu und in `sw.js` das Bild in die Liste `FILES`. Danach einmal
  `node tests/version.test.mjs --write` wie bei jedem Update.
- **Lokal testen:** im App-Ordner `python -m http.server 8765` starten und
  <http://localhost:8765> öffnen.
- **Tests:** Laufen bei jedem Hochladen von selbst (auf GitHub unter „Actions“). Schlägt einer fehl, schickt GitHub
  eine E-Mail. Die Seite wird trotzdem veröffentlicht. Von Hand: z. B. `node tests/planner.test.mjs`
- **Browserprüfungen:** Laufen ebenfalls bei jedem Hochladen. Ein unsichtbares Chrome öffnet die App in Handy- und
  PC-Größe, tippt und klickt und prüft, was zu sehen ist. Von Hand: `node tests/browser/run.mjs` (alle) oder z. B.
  `node tests/browser/run.mjs notiz`. Jede Datei im Ordner `tests/browser` ist eine Prüfung.
- **Sicherung:** Einstellungen → „Sicherung herunterladen“ (JSON-Datei).
