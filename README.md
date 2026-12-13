
# State Timeline Node for Node-RED Dashboard 2.0

The State Timeline node visualizes the history of state changes over time, making it easy to track and analyze how a device, process, or variable has changed states throughout a given period.

## 🚦 What is the State Timeline Node?

The State Timeline node displays a horizontal timeline bar in your Dashboard, where each segment represents a period during which a particular state was active. It is ideal for visualizing on/off cycles, process states, sensor readings, or any discrete state transitions.

![Overview](https://github.com/cgjgh/node-red-dashboard-2-ui-state-timeline/blob/5c19b8da00e14db20e22d2ac63d9cc55127cefd5/assets/overview.png?raw=true)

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

### Example UI

![Details](https://github.com/cgjgh/node-red-dashboard-2-ui-state-timeline/blob/5c19b8da00e14db20e22d2ac63d9cc55127cefd5/assets/details.gif?raw=true)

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

- This node is under active development. Feedback and contributions are welcome!
- Please open issues or pull requests on [GitHub](https://github.com/cgjgh/node-red-dashboard-2-ui-state-timeline).

---

## ☕ Support

If you find this node useful, please consider supporting development:

[![Buy Me A Coffee](https://cdn.buymeacoffee.com/buttons/v2/arial-blue.png)](https://www.buymeacoffee.com/cgjgh)

---

## 📚 License

[Apache-2.0](LICENSE)

