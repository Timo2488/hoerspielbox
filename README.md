<p align="center">
  <img src="header.png" alt="Hörspielbox Logo" width="auto">
</p>

# 🌈 (M)eine Hörspielbox!

**Eine eigene Hörspielbox für Kinder, mit Audiobookshelf als Bibliothek.**

Die Hörspielbox bietet eine kindgerechte Oberfläche mit großen Hörspielcovern und wenigen Bedienelementen. Sie ist für Touchscreens und den Einsatz im Kioskmodus gedacht, etwa auf einem Tablet oder einem geeigneten Echo Show. Die Hörspiele werden aus einer bestehenden Audiobookshelf-Bibliothek geladen. Die Anwendung läuft als eigener Docker-Container.

## Einblick

<div align="center">
  <table>
    <tr>
      <th colspan="2">Classic-Bibliothek</th>
    </tr>
    <tr>
      <td colspan="2" align="center">
        <img src="docs/screenshots/classic.webp" alt="Classic-Bibliothek der Hörspielbox" width="500">
      </td>
    </tr>
    <tr>
      <th>Classic mit Wiedergabe</th>
      <th>Classic im Nachtmodus</th>
    </tr>
    <tr>
      <td align="center">
        <img src="docs/screenshots/classic-playing.webp" alt="Aktives Hörspiel im Classic Mode" width="350">
      </td>
      <td align="center">
        <img src="docs/screenshots/classic-night.webp" alt="Classic Mode mit Sternenhimmel" width="350">
      </td>
    </tr>
    <tr>
      <th>Wiedergabe im Nachtmodus</th>
      <th>Einschlaftimer und Einstellungen</th>
    </tr>
    <tr>
      <td align="center">
        <img src="docs/screenshots/classic-night-playing.webp" alt="Aktives Hörspiel im Nachtmodus" width="350">
      </td>
      <td align="center">
        <img src="docs/screenshots/sleep-timer.webp" alt="Einschlaftimer und Mondmenü" width="350">
      </td>
    </tr>
    <tr>
      <th>CoverFlow</th>
      <th>CoverFlow im Nachtmodus</th>
    </tr>
    <tr>
      <td align="center">
        <img src="docs/screenshots/coverflow.webp" alt="CoverFlow mit ausgewähltem Hörspiel" width="350">
      </td>
      <td align="center">
        <img src="docs/screenshots/coverflow-night.webp" alt="CoverFlow mit Sternen" width="350">
      </td>
    </tr>
    <tr>
      <th>⭐ Meine Lieblinge</th>
      <th>Animierter Sternenhimmel</th>
    </tr>
    <tr>
      <td align="center">
        <img src="docs/screenshots/favorites.webp" alt="Classic-Bibliothek mit Favoritenleiste" width="350">
      </td>
      <td align="center">
        <img src="docs/screenshots/starfield.webp" alt="Sternenhimmel mit Sternschnuppe" width="350">
      </td>
    </tr>
  </table>
</div>

Die Screenshots zeigen eine Beispielbibliothek und teilweise die bisherige neutrale Überschrift. Hörspiele und Cover sind nicht Bestandteil des Programmpakets (die abgebildeten Cover sind in den Screenshots sichtbar).

## Funktionen

* Große Cover und eine einfache Bedienung per Touchscreen.
* Classic Mode und animierter CoverFlow.
* Favoriten durch langes Drücken auf ein Cover.
* Wiedergabe, Pause und Neustart eines Hörspiels.
* Nachtmodus mit einstellbaren Sternen und Sternschnuppen.
* Einschlaftimer mit 15, 30 oder 45 Minuten sowie Hörspielende.
* Sanfte Lautstärkereduzierung zum Timerende (SleepFade).
* Persönliche Ansprache über die optionale Variable `CHILD_NAME`.
* Lokaler Covercache und optionale Diagnoseprotokolle.

## Voraussetzungen

* Ein erreichbarer Audiobookshelf-Server mit einer Hörspielbibliothek und einem API-Schlüssel.
* Ein Host mit Docker, beispielsweise Unraid.
* Ein Browser auf dem gewünschten Anzeigegerät; für den Kioskmodus kann beispielsweise Fully Kiosk Browser genutzt werden.
* Ein persistentes, für UID 1000 beschreibbares Datenverzeichnis.

Die aktuelle Version steht zentral in `package.json`.

## Bedienung

* Cover antippen: Hörspiel starten oder pausieren.
* Cover drei Sekunden gedrückt halten: Favorit hinzufügen oder entfernen.
* Neustartknopf auf dem aktiven Cover: Hörspiel von Anfang an starten.
* Mondmenü: Nachtmodus, Einschlaftimer und Display abdunkeln.

## Installation und Update auf Unraid

**Vor jedem Update den Projektordner und insbesondere das Datenverzeichnis sichern.** Das vorhandene `/data` Volume darf beim Austausch der Programmdateien nicht gelöscht oder überschrieben werden.

1. Den Inhalt des Ordners `hoerspielbox` aus dem ZIP nach `/mnt/cache/appdata/hoerspielbox` kopieren. Bestehendes Datenverzeichnis behalten.
2. Docker Image neu bauen:

   ```sh
   cd /mnt/cache/appdata/hoerspielbox
   docker build -t hoerspielbox:latest .
   ```

3. Den Container in der Unraid Docker Oberfläche über **Edit → Apply** neu erstellen.
4. Browserseite auf dem Echo Show neu laden.

### Konfiguration

| Umgebungsvariable | Bedeutung |
| --- | --- |
| `ABS_URL` | URL des Audiobookshelf Servers (erforderlich) |
| `ABS_API_KEY` | Audiobookshelf API Schlüssel (erforderlich) |
| `CHILD_NAME` | Optional: Name für den Seitentitel, die Überschrift und den Gute-Nacht-Gruß |
| `LIBRARY_ID` | Optional: auf eine Bibliothek beschränken |
| `DATA_DIR` | Optional: Datenverzeichnis, Standard `/data` |
| `DEBUG` | Optional: `true` aktiviert Diagnose in Docker-Logs, Standard `false` |
| `PORT` | Optional: interner HTTP Port, Standard `3080` |
| `STAR_COUNT` | Optional: feste Sternenzahl von 1 bis 200; `0` oder leer verwendet MIN/MAX |
| `STAR_COUNT_MIN` | Optional: Mindestanzahl, Standard `30` |
| `STAR_COUNT_MAX` | Optional: Höchstanzahl, Standard `60` |
| `STAR_BRIGHTNESS` | Optional: Sternhelligkeit von `1` (schwach) bis `10` (stark), `0` deaktiviert Sterne und Sternschnuppen, Standard `7` |
| `STAR_SIZE` | Optional: Größenfaktor von `0` bis `4`, z. B. `2` für doppelte Größe; `0` oder leer bedeutet Standard `1` |
| `STAR_SHOOTING` | Optional: `true` (Standard) oder `false` für gelegentliche Sternschnuppen |
| `STAR_SHOOTING_MIN` | Optional: Mindestpause in Sekunden, Standard `30`, Bereich `5` bis `3600` |
| `STAR_SHOOTING_MAX` | Optional: Höchstpause in Sekunden, Standard `90`, Bereich `5` bis `3600` |

Beispiele für Unraid unter **Docker → Hörspielbox → Edit → Add another Path, Port, Variable, Label or Device → Variable**:

* Persönliche Ansprache: `CHILD_NAME` als Key und den gewünschten Namen als Value eintragen. Beispielsweise ergibt `CHILD_NAME=Alex` die Überschrift „🌈 Alex's Hörspielbox!“. Ohne Namen oder bei einem Wert aus Leerzeichen erscheinen „(M)eine Hörspielbox!“ und „Gute Nacht!“.
* Feste Anzahl: `STAR_COUNT=100`
* Zufällige Anzahl: `STAR_COUNT_MIN=50` und `STAR_COUNT_MAX=100` (dabei `STAR_COUNT` nicht setzen)
* Deutlich heller: `STAR_BRIGHTNESS=9`
* Größere Sterne für Echo Show: `STAR_SIZE=2`
* Keine Sternschnuppen: `STAR_SHOOTING=false`

Leere oder ungültige Variablen verwenden den jeweiligen Standardwert. `STAR_COUNT_MIN=0` und `STAR_COUNT_MAX=0` deaktivieren feste Sterne, lassen Sternschnuppen aber aktiv. `STAR_BRIGHTNESS=0` deaktiviert beides. Sternschnuppen erscheinen einzeln und nur im sichtbaren Nachtmodus. Bei aktivierter Einstellung beträgt die Pause zwischen den Sternschnuppen standardmäßig 30 bis 90 Sekunden.

Die Sternenzahl und ihre Positionen werden bei jedem erneuten Einschalten des Nachtmodus zufällig bestimmt. Änderungen der Docker-Variablen werden nach **Apply** und anschließendem Neuladen der Hörspielbox-Seite wirksam. Es werden höchstens 200 Sterne erzeugt, um die Geräteperformance zu schützen.


Der Container läuft laut Dockerfile als Benutzer `node` (UID 1000). Das persistente Datenverzeichnis muss für diesen Benutzer beschreibbar sein. Bei der **Erstinstallation** oder wenn die Berechtigungen fehlen:

```sh
mkdir -p /mnt/cache/appdata/hoerspielbox/data
chown 1000:1000 /mnt/cache/appdata/hoerspielbox/data
chmod 755 /mnt/cache/appdata/hoerspielbox/data
```

Die Hostverzeichniszuordnung für `/data` muss in der Unraid Containerkonfiguration bestehen bleiben. Favoriten liegen unter `/data/favorites.json`, optimierte WebP Cover unter `/data/covers-v1`.

**Sicherheit:** Der Favoritenendpunkt ist bewusst ohne zusätzliche Passwortabfrage erreichbar. Die Anwendung nur in einem vertrauenswürdigen Netzwerk oder hinter einer geeigneten Zugriffskontrolle bereitstellen.

## Versionsverwaltung und Releases

`package.json` ist die **einzige Versionsquelle**. Der Server übernimmt die Versionsnummer für die Audiobookshelf Clientkennung, die HTML Versionsanzeige und den Cacheparameter von `app.js`. `/VERSION.txt` wird zur Laufzeit bereitgestellt und ist keine Datei im Projekt.

Auf einem Entwicklungsrechner mit Node.js (mindestens 22) und `zip`:

```sh
npm run check:version
npm run release -- 1.13.1
```

Das Releaseskript aktualisiert die Version in `package.json`, prüft die Versionsverwendung und erzeugt ein ZIP mit passendem Dateinamen. Die Versionshistorie steht in [`CHANGELOG.md`](CHANGELOG.md). Die Beispielversion oben entspricht diesem Release.

## Diagnose und Covercache

`DEBUG=true` in Unraid setzen, Container neu erstellen und Browserseite neu laden.
`docker logs --timestamps --tail 300 hoerspielbox` zeigt Server- und Browserereignisse.
Browserereignisse werden alle fünf Sekunden gesammelt übertragen; bei fehlender Verbindung bleiben bis zu 100 Ereignisse im Arbeitsspeicher (ein Neuladen verwirft sie). Keine Tokens oder Stream-URLs in den neuen Diagnosemeldungen. Docker-Logrotation separat konfigurieren.

Coverversionen verwenden ABS `updatedAt` und `media.coverPath` sowie ein UTC-Tagesfenster als Fallback. Änderungen werden beim nächsten Laden der Bibliothek erkannt, nicht live auf einer bereits geöffneten Seite. Falls ABS keine Metadatenänderung meldet, spätestens beim Laden am nächsten UTC-Tag. Alte versionierte Dateien werden nach sieben Tagen bei einer Cachebereinigung entfernt. Bestehende unversionierte Dateien bleiben erhalten.

## Lizenz

Copyright © 2026 Timo Heinsohn.

Die Hörspielbox ist Source Available unter der Hörspielbox License (HBL) v1.0. Private und nichtkommerzielle Nutzung, Veränderung und Weitergabe sind kostenlos gestattet. Kommerzielle Nutzung bedarf der vorherigen schriftlichen Zustimmung des Urheberrechtsinhabers.

Siehe [LICENSE](LICENSE) (Englisch) und [LICENSE.de.md](LICENSE.de.md) (Deutsch). Drittanbieterkomponenten behalten ihre jeweiligen Lizenzen.

## ☕ Unterstütze das Projekt

Die Hörspielbox ist ein privates Herzensprojekt. Die private und nichtkommerzielle Nutzung bleibt kostenlos. Wenn dir die Hörspielbox gefällt und du die weitere Entwicklung unterstützen möchtest, kannst du mir gerne einen Kaffee spendieren. Die Unterstützung ist natürlich freiwillig und gewährt keine kommerziellen Nutzungsrechte.

[![Ko-fi](https://img.shields.io/badge/Ko--fi-Unterst%C3%BCtze%20das%20Projekt-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/hoerspielbox)
