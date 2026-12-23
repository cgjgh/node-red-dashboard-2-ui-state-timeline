
# State Timeline Node for Node-RED Dashboard 2.0

[![npm version](https://img.shields.io/npm/v/%40cgjgh%2Fnode-red-dashboard-2-ui-state-timeline)](https://www.npmjs.com/package/@cgjgh/node-red-dashboard-2-ui-state-timeline)
[![CI](https://github.com/cgjgh/node-red-dashboard-2-ui-state-timeline/actions/workflows/ci.yml/badge.svg)](https://github.com/cgjgh/node-red-dashboard-2-ui-state-timeline/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Dashboard 2.0](https://img.shields.io/badge/FlowFuse-Dashboard%202.0-4F46E5)](https://dashboard.flowfuse.com/)

The State Timeline node visualizes the history of state changes over time, making it easy to track and analyze how a device, process, or variable has changed states throughout a given period.

![ui-state-timeline dark theme preview](https://raw.githubusercontent.com/cgjgh/node-red-dashboard-2-ui-state-timeline/main/assets/preview-dark.png)

## Previews

### Light Theme

![ui-state-timeline light theme preview](https://raw.githubusercontent.com/cgjgh/node-red-dashboard-2-ui-state-timeline/main/assets/preview-light.png)

### Interactive Details

![Details](https://raw.githubusercontent.com/cgjgh/node-red-dashboard-2-ui-state-timeline/main/assets/details.gif)

### Node & Flow Overview

![ui-state-timeline Node-RED flow overview](https://raw.githubusercontent.com/cgjgh/node-red-dashboard-2-ui-state-timeline/main/assets/node-flow.png)

## 🚦 What is the State Timeline Node?

The State Timeline node displays a horizontal timeline bar in your Dashboard, where each segment represents a period during which a particular state was active. It is ideal for visualizing on/off cycles, process states, sensor readings, or any discrete state transitions.

---

## ✨ Features

- **Visual State History:** See a clear, color-coded timeline of state changes.
- **Customizable States:** Define your own states, labels, and colors (`str`, `num`, `bool`, `json`).
- **Flexible Time Range:** Limit the displayed history to a configurable window (e.g., last 24 hours).
- **Live Updates:** Periodically extend the end time of the current state segment at a configurable interval (down to 1 second).
- **Seconds & Sub-Second Precision:** Format timestamps with `ss`, `s`, and `SSS`, and view durations down to seconds and milliseconds.
- **Time Zone Support:** Format timestamps using Browser Local Time, Server Local Time, UTC, or a custom IANA time zone.
- **Time Markers:** Show time labels at segment boundaries or only at the start/end.
- **Detailed Tooltips:** Hover over segments to see start/end times and durations.
- **On-Click JSON Output:** Optionally emit clicked segment details as JSON for downstream flows or database updates.
- **Dynamic Runtime Updates:** Override label/title, timeframe, time formats, timezone, and display options via `msg.ui_update`.
- **Dashboard Integration:** Seamless integration with Node-RED Dashboard 2.0.
- **Persistent State:** Timeline history is preserved across Node-RED restarts.
- **Multi-language Support:** UI labels and configuration support multiple languages.

---

## 📦 Installation

You can install this node directly from the **Manage Palette** menu in Node-RED.

Or, from your Node-RED user directory (typically `~/.node-red`):

```sh
npm install @cgjgh/node-red-dashboard-2-ui-state-timeline
```

---

## 🛠️ Node Configuration

### Node Properties

- **Group:** Dashboard group to display the timeline in (required).
- **Name:** Optional name for the node.
- **Label:** Title shown above the timeline bar.
- **Bar Height:** Height of the timeline bar (in pixels).
- **States:** Define the possible states, each with:
  - **Label:** Human-readable name.
  - **Value:** The value to match in incoming messages.
  - **Type:** Data type (`str`, `num`, `bool`, `json`).
  - **Color:** Color for the timeline segment.
- **Timeline & Details Time Formats:** Format timestamps with tokens including seconds and milliseconds (`YYYY`, `YY`, `MM`, `M`, `DD`, `D`, `HH`, `H`, `hh`, `h`, `mm`, `m`, `ss`, `s`, `SSS`, `a`, `A`, and `[literal]`).
- **Time Zone:** Choose `Browser Local Time` (default), `Server Local Time`, `UTC`, or a `Custom IANA Time Zone` (e.g., `America/New_York`).
- **Min Label Gap (%):** Minimum percentage gap between time labels.
- **Time Range Limit:** How much history to display (e.g., 24).
- **Time Range Unit:** Unit for the range (seconds, minutes, hours, days, weeks).
- **Live Update & Update Interval (s):** If enabled, the current segment's end time updates periodically (configurable in seconds, default 5s).
- **Show Time Markers:** Show time labels at segment boundaries.
- **Show Only Start/End Times:** Only show time at the start and end of the timeline.
- **Persist State:** Save timeline history across Node-RED restarts (enabled by default).
- **Output on Click:** Emit segment details JSON when a user clicks a timeline segment.

---

## 🔗 Usage

1. **Add the node** to your flow and connect it to the data source whose state you want to visualize.
2. **Configure the states** you want to track (e.g., On/Off, Open/Closed, etc.).
3. **Send messages** to the node with one of the following payload formats:

### Input Message Formats

#### Payload Field Explanations

- `time`: Unix timestamp in milliseconds since the Unix epoch (January 1, 1970, 00:00:00 UTC) (e.g., `1710000000000`). Optional for single state objects (defaults to the current time if omitted).
- `state`: Value matching one of your configured states (e.g., `"on"`)

#### Single State Change (Object)

```json
{
  "payload": {
    "time": 1710000000000,
    "state": "on"
  }
}
```

#### Array of State Changes

```json
{
  "payload": [
    { "time": 1710000000000, "state": "on" },
    { "time": 1710003600000, "state": "off" },
    { "time": 1710007200000, "state": "on" }
  ]
}
```

#### Direct State Value (String/Number/Boolean)

Send a direct state value as the payload. The node uses the current time as the timestamp and processes the state if it matches one of your configured states and is of the correct type.

```json
{
  "payload": "on"
}
```
or
```json
{
  "payload": 1
}
```
or
```json
{
  "payload": true
}
```

- The node will check that the value matches one of your configured states and is of the correct type (as set in the node configuration).
- If valid, the node will use the current time for the state change.

#### Clear Timeline

Send an empty array to clear all stored and displayed timeline segments:

```json
{
  "payload": []
}
```

**Note:**  
If the payload is a direct value (not an object or array), it must match both the value and type of one of your configured states. Otherwise, the message will be ignored and an error will be logged.

- The node will build the timeline from the provided state changes.
- Timestamps must be in milliseconds since the Unix epoch (January 1, 1970, 00:00:00 UTC).

### Dynamic Properties (`msg.ui_update`)

Send `msg.ui_update` (with or without `msg.payload`) to update widget properties at runtime, such as `label`/`title`, `barHeight`, `states`, `timelineTimeFormat`, `detailsTimeFormat`, `timeZone`, `customTimeZone`, `minTimeLabelGap`, `rangeLimit`, `rangeLimitUnit` (seconds or `"seconds"`/`"minutes"`/`"hours"`/`"days"`/`"weeks"`), `liveUpdate`, `liveUpdateInterval`, `showTimeMarkers`, `showOnlyStartEndTimes`, and `outputOnClick`.

```json
{
  "ui_update": {
    "title": "Pump History",
    "rangeLimit": 7,
    "rangeLimitUnit": "days"
  }
}
```

### Output

- The node outputs the current timeline as:
  ```json
  {
    "payload": {
      "stateData": [
        { "start": "2024-03-09T10:00:00.000Z", "end": "2024-03-09T11:00:00.000Z", "state": "on" }
      ]
    }
  }
  ```
- When **Output on Click** is enabled and a segment is clicked in the dashboard, the node emits:
  ```json
  {
    "event": "click",
    "payload": {
      "state": "on",
      "label": "On",
      "color": "#009933",
      "start": "2024-03-09T10:00:00.000Z",
      "end": "2024-03-09T11:00:00.000Z",
      "startMs": 1710000000000,
      "endMs": 1710003600000,
      "startFormatted": "3/9/24 10:00:00 AM",
      "endFormatted": "3/9/24 11:00:00 AM",
      "duration": 3600000,
      "durationFormatted": "1 hour",
      "index": 0
    }
  }
  ```
- This can be used for further processing or logging.

---

## 🖥️ Dashboard Display

- Each state is shown as a colored segment.
- Hovering over a segment shows a tooltip with:
  - State label
  - Start time
  - End time
  - Duration
- Clicking a segment emits its JSON details when **Output on Click** is enabled.
- Time markers are shown according to your configuration.
---

## 🧑‍💻 Development & Contributions

Uses [`@cgjgh/node-red-dashboard-2-test-kit`](https://github.com/cgjgh/node-red-dashboard-2-test-kit) for unit, server, bundle, Vue component, workbench, and E2E workflows:

```bash
npm install
npm run build         # Builds ui/dist/ui-state-timeline.umd.js
npm test              # Runs unit + Vitest Vue component tests
npm run workbench     # Opens Vite HMR 5-theme UI sandbox (d2-workbench)
npm run dev:nodered   # Boots isolated local Node-RED (pass -- --docker for Docker backend)
npm run test:e2e      # Runs Playwright E2E tests (requires @playwright/test + node-red)
```

- This node is under active development. Feedback and contributions are welcome!
- Please open issues or pull requests on [GitHub](https://github.com/cgjgh/node-red-dashboard-2-ui-state-timeline).

---

## Remote Access & Auth for Dashboard 2.0

All features in this widget work 100% standalone and offline. If you need secure remote access to your self-hosted Node-RED Editor and Dashboard 2.0 without port forwarding or `settings.js` edits—plus per-page RBAC and `msg._client.user` identity—check out **[NR Connect](https://nr-connect.com/)** (`@nr-connect/node-red`), a zero-config companion plugin I built.

## More Dashboard 2.0 Nodes

- **[ui-time-range](https://github.com/cgjgh/node-red-dashboard-2-ui-time-range)** — Grafana-style time range selector & auto-refresh toolbar
- **[ui-map](https://github.com/cgjgh/node-red-dashboard-2-ui-map)** — Native interactive Leaflet map with tracks, geofences, and heatmaps
- **[ui-media](https://github.com/cgjgh/node-red-dashboard-2-ui-media)** — Image, MJPEG, video, gallery/carousel, and AI/CV overlay viewer
- **[ui-svg](https://github.com/cgjgh/node-red-dashboard-2-ui-svg)** — Two-way interactive SVG & floorplan widget with declarative bindings
- **[ui-scheduler](https://github.com/cgjgh/node-red-dashboard-2-ui-scheduler)** — Multi-language Dashboard 2.0 schedule & solar/cron builder
- **[ui-slide-confirm](https://github.com/cgjgh/node-red-dashboard-2-ui-slide-confirm)** — Slide-to-confirm safety control

---

## ☕ Support

If you find this node useful, please consider supporting development:

[![Buy Me A Coffee](https://cdn.buymeacoffee.com/buttons/v2/arial-blue.png)](https://www.buymeacoffee.com/cgjgh)

---

## 📚 License

[Apache-2.0](LICENSE)

