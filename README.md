# Projekt ZERO · Phil Kirchner

Lokales Portfolio für Softwareentwicklung aus Freising. Eine durchgehende, scrollgesteuerte Netzszene entfaltet sich vom gebündelten Fächer zum neuronalen Netzwerk. Verbindungen und Partikel breiten sich zwischen den Inhaltsabschnitten aus. Farben und Überschriften gehen mit dem Scrollweg ineinander über. Für jeden Textblock verbindet sich ein passender Netzwerkknoten mit der Blockkante; derselbe Scrollfortschritt zeichnet die Verbindung und baut den Text beim Eintreten auf sowie beim Verlassen des Bildbereichs wieder ab. Rückwärts scrollen kehrt den Vorgang um. Die Szene bleibt als Teil des Seitenhintergrunds bestehen.

Auf schmalen Displays bis 720 CSS-Pixeln läuft dieselbe Netzszene hochkant durch die Seite. Die vorhandenen Fasern reagieren auf Scrollrichtung und Scrollstärke: Sie wellen sich, verändern kurz ihre Breite und tragen wandernde Lichtsignale direkt auf den Linien. Ein gemeinsamer, fortlaufender Linienfluss folgt der aktuellen Kapitelkontur; einzelne Karten erhalten keine zusätzlichen Rahmen. Es gibt keine separaten Kapitelmotive und keinen dafür reservierten Zwischenraum. Inhalte und Bedienelemente bleiben im HTML; das Canvas bildet den durchgehenden Hintergrund.

## Lokal starten

Voraussetzung ist Node.js 18 oder neuer.

Unter Windows öffnet `Start-Projekt-ZERO.cmd` die vollständige Website per Doppelklick im Standardbrowser. Die Adresse steht im Starterfenster. Falls der vorgesehene Port belegt ist, wählt der Starter einen freien Port. Das Fenster bleibt während der Vorschau geöffnet. Strg+C beendet den Server.

Für die mobile Ansicht stehen die Gerätegrößen in den Browser-Entwicklertools zur Verfügung.

Manueller Start im Terminal

    node server.mjs

Die Seite öffnet unter http://127.0.0.1:4173. Der Server lauscht standardmäßig nur auf dem lokalen Rechner. Mit Ctrl+C lässt er sich beenden. Einen anderen Port kann man in PowerShell mit $env:PORT=5173 setzen.

## Bedienung

- Mit Mausrad, Trackpad, Touch oder Tastatur durch die Abschnitte scrollen. Die Netzwerkformen entwickeln sich dabei vorwärts und rückwärts; bei reduzierter Bewegung bleibt das Signal an der aktuellen Scrollphase stehen.
- Auf kleinen Bildschirmen zeigt „Scrollen öffnet das Netz“ die Reaktion des durchgehenden Linienfelds auf die Scrollbewegung.
- Maus und Stift bewegen die Linien in ihrer Nähe. Dicht beieinanderliegende Stränge geben einen Teil der Bewegung weiter. Scrollen und das Auswählen einer Laufbahnstation oder Kompetenz lösen Lichtimpulse im Netz aus.
- Die Kopfnavigation führt zu Profil, Arbeitsfeldern, Laufbahn und Kompetenzen. Auf kleinen Bildschirmen enthält das Menü die Abschnittslinks.
- Hover oder Fokus auf einem Textblock, einer Laufbahnstation oder Kompetenz hebt die zugehörigen Verbindungen und Knoten hervor. Laufbahnstationen lassen sich außerdem auswählen; beim Scrollen bauen sich die verbundenen Inhalte entlang der Stationen auf.
- Die Pausentaste in der Kopfleiste hält die automatische Bewegung an. Bei aktivierter Betriebssystemeinstellung für reduzierte Bewegung zeigt die Seite ruhige Szenenzustände.

## Aufbau

| Datei | Funktion |
|---|---|
| index.html | Inhalte, Anker und semantische Bedienelemente |
| styles.css | Responsives Layout, Typografie, Fokus und reduzierte Bewegung |
| scene.js | Linienbahnen, Seitenwechsel, wandernde Lichtpunkte und Trefferflächen |
| membrane.js | Blockbezogene, elliptische Textfreiräume und sanfte Strömung entlang ihrer Ränder |
| swarm.js | Räumliche Nachbarschaft der Stränge, Federbewegung und Signale zwischen Knoten |
| typography.js | Bewegungen und durchlaufende Farben der HTML-Überschriften |
| script.js | Zuordnung von Scrollposition zu Szene, Laufbahn, Navigation und Bedienzuständen |
| server.mjs | Lokale statische Vorschau mit Node.js |

Die Szene wird aus prozeduraler Geometrie gerendert. Knoten, Dendriten und Synapsen bilden ein gemeinsames Netz. Beim Scrollen verzweigt und verdichtet es sich abschnittsweise; Signale wandern entlang der Verbindungen. Scrollposition, Farbpalette und Überschriften teilen denselben gedämpften Fortschritt. Die lokale Seite benötigt keine Paketinstallation und keine externen Medien oder Schriftdateien.

## Bewegung und Leistung in v61.11

- Der Browser verarbeitet Scrollen und Anker nativ. Eine gedämpfte Bewegung in CSS-Pixeln steuert die Kontur und die Texteinblendung. Ihre Geschwindigkeit bestimmt den Impuls im Netz. Bei schnellen Gesten ist der Abstand zum Inhalt auf 28 Pixel im mobilen Layout bis 720 Pixel Breite und 62 Pixel im Desktoplayout begrenzt.
- Die 68 Desktop- und 48 Mobilstränge bleiben erhalten. Die Grundkurve verwendet 128 beziehungsweise 96 Schritte. An kritischen Bögen kommen zusätzliche Punkte hinzu. Nahezu gerade Segmente werden zum Zeichnen mit höchstens 0,2 CSS-Pixeln seitlicher Abweichung zusammengefasst.
- Bei einem Wechsel zwischen links- und rechtsbündigen Desktopblöcken trägt ein weicher S-Bogen mehr bestehende Fasern durch die Mitte. Quintische Übergänge und ein gerundeter Freiraum halten die Linien flüssig; gleichseitige Übergänge und die mobile Ansicht behalten ihren bisherigen Verlauf.
- Der mittlere Korridor hat eine weiche Breite statt eines gemeinsamen Fluchtpunkts. Ein schmalerer Auslauf und eine kompaktere Knotenverteilung verhindern sternförmige Strahlen. Die Hauptfasern werden nur leicht von ihren Knoten angezogen; die Synapsen zeichnen die vollständigen Verbindungen.
- Sichtbare Inhaltsblöcke erhalten jeweils einen zusammenhängenden Freiraum. Überschriften werden als ganzer Block geführt und nicht zeilenweise umströmt. Nahe Elemente im selben Abschnitt können zu einer gemeinsamen Öffnung zusammenlaufen.
- Die Freiräume sind elliptisch und großzügig bemessen. Eine sanft veränderliche Kontur lenkt die Fasern außen herum, damit Text lesbar bleibt und die Linien wie ein strömender Schwarm weiterfließen. Die mobile Ansicht behält den vertikalen Fluss.
- Ein Liniensegment, das zwischen zwei Kurvenpunkten durch eine Öffnung schneiden würde, folgt einem kurzen Bogen am Rand. Im Freiraum liegen dadurch weniger Fasern; am äußeren Rand werden sie leicht hervorgehoben.
- Stränge in räumlicher Nähe ziehen sich bei geringer Dichte an, weichen bei hoher Dichte aus und übernehmen einen Teil der Bewegung ihrer Nachbarn. Ein Raster begrenzt den Rechenaufwand bei großen Bündeln.
- Die Lichtpunkte und ihre kurzen Spuren folgen der gemessenen Länge der gerundeten Bahnen. Die Federbewegung rechnet in festen Schritten von 1/60 Sekunde, die Wellen auf der Kontur in Schritten von 1/120 Sekunde.
- Bei wiederholt langen Bildabständen kann die Seite die Auflösung des Hintergrund-Canvas in Stufen reduzieren. Die gewählte Stufe bleibt bis zur nächsten Größenänderung erhalten. Text, Navigation und Schaltflächen bleiben HTML.
- Die unveränderte Referenz v59 liegt unter [output/skills/zero-line-flow](output/skills/zero-line-flow/SKILL.md).
- Die [lokale Prüfung](output/playwright/v61/Pruefbericht.md) dokumentiert die vorherige Fassung v61.1 und enthält den Vergleich mit v60. Die Desktopaufnahmen der vorherigen Fassung liegen unter [output/playwright/v61.2](output/playwright/v61.2/).

## Projektablauf und Rollout

Der [Ablauf- und Implementierungsplan für V2](docs/superpowers/plans/2026-11-11-zero-v2-scroll-erlebnis.md) enthält die Dramaturgie, Arbeitsschritte, Prüfkriterien und Freigaben für die Veröffentlichung. Der V1-Plan dokumentiert den ersten Entwurf.

Vor der Veröffentlichung folgen die Freigabe der Inhalte, Prüfung auf Zielgeräten, die Entscheidung zu Hosting und Domain sowie die Ergänzung erforderlicher Rechtsseiten und Metadaten.
