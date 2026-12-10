# Solar Motion & Shadows

Interactive model of the shadow cast by a one-meter vertical pole in Mountain View, California, on November 8 and November 22, 2026.

**Charlie Englund · ASTR 15L · De Anza College · Fall 2026**

The page is a static site. Open it through a local web server, or publish the repository with GitHub Pages. The Sun positions on the page are Stellarium readings stored in `stellarium-data.csv`. The shadow lengths and the findings are calculated in the browser from those readings.

## Research question

How does the Sun’s position affect a pole’s shadow, and does the shortest shadow occur exactly at noon?

## Data collection

I had planned to measure shadows outside. The weather made consistent measurements difficult, so I used Stellarium Desktop instead. The observer was Mountain View, 37.3861° N, 122.0839° W. Both dates are after the return to Pacific Standard Time on November 1, 2026, so every clock time is PST, UTC−8. The script converts each observation to UTC before asking Stellarium for the Sun, so the computer’s own time zone does not change the readings.

`mountain-view-sun.ssc` records the Sun’s apparent altitude and azimuth:

- every 30 minutes from 10:00 AM through 2:00 PM
- every minute from 11:40 AM through 12:10 PM

Noon is in both lists, so the duplicate is removed. That is 39 times per date and 78 rows. The minute samples are there because I wanted to see whether the shortest shadow fell exactly at 12:00 PM.

To collect the file again, open Stellarium, press F12, and run `mountain-view-sun.ssc`. Stellarium writes `stellarium-data.csv` next to its `output.txt`, in `~/Library/Application Support/Stellarium/` on macOS. That file is the one shipped with this project.

## Methodology

The model is a one-meter vertical pole on flat ground. The pole and its shadow form a right triangle, so

```text
shadow length = pole height / tan(solar altitude)
```

Solar altitude is converted from degrees to radians before the tangent is taken. The shadow points opposite the Sun:

```text
shadow azimuth = (solar azimuth + 180°) mod 360
```

North is 0°, east is 90°, south is 180°, and west is 270°. The results table uses only the 78 scheduled readings. Motion between those readings is interpolation for the animation, and those frames are not used in the findings.

## Project structure

```text
index.html                  Page
css/styles.css              Layout and typography
stellarium-data.csv         78 Stellarium altitude and azimuth readings
mountain-view-sun.ssc       Stellarium script that records those readings
js/config.js                Location, dates, pole height, colors
js/time.js                  Observation schedule and clock formatting
js/shadow.js                Shadow length, direction, and ground point
js/dataset.js               CSV parsing and interpolation
js/analysis.js              Findings computed from the readings
js/scene.js                 Three.js pole, Sun, shadow, and compass
js/graphs.js                Shadow-length chart
js/main.js                  Connects the data to the page
vendor/                     Three.js, Chart.js, and the Inter font
tests/model.test.mjs        Checks the schedule, the geometry, and the imported readings
```

`js/solar.js` and `js/checks.js` hold the earlier calculated-position checks. They are not shown on the page. The public site uses the Stellarium file only.

## Run it locally on macOS

From the project folder:

```bash
python3 -m http.server 8765
```

Then open [http://127.0.0.1:8765](http://127.0.0.1:8765).

Do not open `index.html` by double-clicking it. The browser blocks module scripts on a `file://` page, so the simulation would not start.

The optional checks, which do not start the website, are:

```bash
node tests/model.test.mjs
```

Node is only needed for that command. Viewing the site does not require Node or a build step.

## GitHub Pages

The site is static, and `index.html` is at the repository root. Paths to the script, the style sheet, the libraries, and the CSV are relative.

1. Push the `main` branch to GitHub.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Select `main` and the folder `/ (root)`, then save.
5. After the deployment finishes, the site is at `https://<user>.github.io/<repository>/`.

## AI assistance

Cursor helped me build the page, the shadow geometry, the Three.js scene, and the Stellarium script. The 78 altitudes and azimuths came from Stellarium. The findings on the page are calculated from that file when it loads. They are not numbers typed in ahead of time.

## Limitations

- The pole is treated as a thin vertical line on flat ground, with nothing blocking the Sun. The drawn shadow has a little width so it can be seen. The tip is the calculated point.
- The Sun in the scene is a direction marker, not a scale model of distance or size.
- Stellarium’s atmosphere and “azimuth from south” setting change the recorded angles. The script asks for apparent altitude and azimuth and turns off south-based azimuth when that setting is available.
- Animation between readings is linear. It is not used in the reported shortest shadow or maximum altitude.
- One-minute readings can place the shortest shadow only on an observed minute.
- Both dates use Pacific Standard Time, UTC−8. The page does not follow the computer’s time zone.
