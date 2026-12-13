const fs = require('fs')
const path = require('path')

const UNIT_MAP = {
    s: 1,
    sec: 1,
    secs: 1,
    second: 1,
    seconds: 1,
    m: 60,
    min: 60,
    mins: 60,
    minute: 60,
    minutes: 60,
    h: 3600,
    hr: 3600,
    hrs: 3600,
    hour: 3600,
    hours: 3600,
    d: 86400,
    day: 86400,
    days: 86400,
    w: 604800,
    wk: 604800,
    wks: 604800,
    week: 604800,
    weeks: 604800
}

/**
 * Helper to map hex color to Node-RED status fill color
 * @param {string} hex - Hex color code (with or without #)
 * @returns {string} - Node-RED status fill color name
 */
function mapHexToStatusFill (hex) {
    if (!hex) return 'grey'
    hex = hex.replace('#', '')
    const r = parseInt(hex.substring(0, 2), 16)
    const g = parseInt(hex.substring(2, 4), 16)
    const b = parseInt(hex.substring(4, 6), 16)
    const colors = {
        red: [255, 0, 0],
        green: [0, 128, 0],
        yellow: [255, 255, 0],
        blue: [0, 0, 255],
        grey: [153, 153, 153]
    }
    let minDist = Infinity
    let nearest = 'grey'
    for (const [name, rgb] of Object.entries(colors)) {
        const dist = Math.sqrt(
            Math.pow(r - rgb[0], 2) +
            Math.pow(g - rgb[1], 2) +
            Math.pow(b - rgb[2], 2)
        )
        if (dist < minDist) {
            minDist = dist
            nearest = name
        }
    }
    return nearest
}

/**
 * Parse a range limit unit (seconds number, numeric string, or unit name) into seconds.
 * @param {string|number} unit - Unit specification (e.g. 3600, '3600', 'hours', 'days').
 * @returns {number|null} - Number of seconds, or null if invalid.
 */
function parseRangeLimitUnit (unit) {
    if (unit === null || unit === undefined || unit === '') {
        return null
    }
    if (typeof unit === 'number') {
        return Number.isFinite(unit) && unit > 0 ? unit : null
    }
    if (typeof unit === 'string') {
        const trimmed = unit.trim()
        if (!trimmed) return null
        const numeric = Number(trimmed)
        if (!isNaN(numeric) && Number.isFinite(numeric) && numeric > 0) {
            return numeric
        }
        const mapped = UNIT_MAP[trimmed.toLowerCase()]
        return mapped || null
    }
    return null
}

/**
 * Compute time window duration in milliseconds.
 * @param {number|string} rangeLimit
 * @param {number|string} rangeLimitUnit
 * @returns {number}
 */
function getWindowMs (rangeLimit, rangeLimitUnit) {
    const limit = Number(rangeLimit)
    const unit = parseRangeLimitUnit(rangeLimitUnit)
    if (Number.isFinite(limit) && limit > 0 && unit && unit > 0) {
        return limit * unit * 1000
    }
    return 0
}

/**
 * Filter segments by a time window (ms) and clip start times of partially overlapping segments.
 * @param {Array} segments - Array of { start, end, state }
 * @param {number} windowMs - Window duration in milliseconds
 * @returns {Array}
 */
function filterSegmentsByWindowMs (segments, windowMs) {
    if (!windowMs || windowMs <= 0) return segments
    const now = Date.now()
    const windowStart = now - windowMs
    const filtered = []

    for (const seg of segments) {
        if (seg.end < windowStart) {
            continue
        }
        if (seg.start >= windowStart) {
            filtered.push(seg)
        } else if (seg.start < windowStart && seg.end >= windowStart) {
            filtered.push({
                ...seg,
                start: windowStart
            })
        }
    }
    return filtered
}

/**
 * Format internal numeric segments to ISO string payloads for Dashboard / output messages.
 * @param {Array} segments
 * @returns {Array}
 */
function formatSegmentsForOutput (segments) {
    return segments.map(segment => ({
        start: new Date(segment.start).toISOString(),
        end: new Date(segment.end).toISOString(),
        state: segment.state
    }))
}

/**
 * Compare two state values (supports primitives and plain objects/arrays).
 * @param {*} a
 * @param {*} b
 * @returns {boolean}
 */
function stateValuesEqual (a, b) {
    if (a === b) return true
    if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
        try {
            return JSON.stringify(a) === JSON.stringify(b)
        } catch (_err) {
            return false
        }
    }
    return false
}

/**
 * Find the matching state configuration entry for a given state value.
 * @param {Array} states
 * @param {*} value
 * @returns {object|undefined}
 */
function findStateConfig (states, value) {
    return (states || []).find(s => stateValuesEqual(s.value, value))
}

module.exports = function (RED) {
    function StateTimelineNode (config) {
        RED.nodes.createNode(this, config)
        const node = this

        // Set initial status: grey dot and 'none'
        node.status({
            shape: 'dot',
            fill: 'grey',
            text: 'none'
        })

        // Evaluate configured state values to their configured types
        config.states = Array.isArray(config.states) ? config.states : []
        config.states.forEach(state => {
            if (state && state.valueType && typeof state.value === 'string') {
                state.value = RED.util.evaluateNodeProperty(state.value, state.valueType, node)
            }
        })

        // Expose server-side time zone and defaults for the Dashboard client
        config.serverTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
        config.timeZone = config.timeZone || 'browser'
        config.customTimeZone = config.customTimeZone || ''
        config.outputOnClick = !!config.outputOnClick
        config.liveUpdateInterval = Math.max(1, Number(config.liveUpdateInterval) || 5)

        // Retrieve the dashboard group and base
        const group = RED.nodes.getNode(config.group)
        if (!group) {
            node.error('No group configured')
            node.status({
                shape: 'ring',
                fill: 'red',
                text: 'no group'
            })
            return
        }
        const base = group ? group.getBase() : null
        if (!base) {
            node.error('No base configured')
            node.status({
                shape: 'ring',
                fill: 'red',
                text: 'no base'
            })
            return
        }

        // Mutable runtime configuration (supports dynamic overrides via msg.ui_update)
        let activeStates = config.states.map(s => ({ ...s }))
        let liveUpdate = !!config.liveUpdate
        let liveUpdateInterval = config.liveUpdateInterval
        let activeRangeLimit = Number(config.rangeLimit) || 24
        let activeRangeLimitUnit = parseRangeLimitUnit(config.rangeLimitUnit) || 3600

        // Restore any previously set dynamic state if redeploying partially
        const savedDynamicState = base.stores?.state && typeof base.stores.state.getAll === 'function'
            ? base.stores.state.getAll(node.id)
            : null
        if (savedDynamicState) {
            if (Array.isArray(savedDynamicState.states) && savedDynamicState.states.length > 0) {
                activeStates = savedDynamicState.states.map(s => ({ ...s }))
            }
            if (typeof savedDynamicState.liveUpdate === 'boolean') {
                liveUpdate = savedDynamicState.liveUpdate
            }
            if (Number(savedDynamicState.liveUpdateInterval) >= 1) {
                liveUpdateInterval = Number(savedDynamicState.liveUpdateInterval)
            }
            if (Number(savedDynamicState.rangeLimit) > 0) {
                activeRangeLimit = Number(savedDynamicState.rangeLimit)
            }
            const parsedSavedUnit = parseRangeLimitUnit(savedDynamicState.rangeLimitUnit)
            if (parsedSavedUnit) {
                activeRangeLimitUnit = parsedSavedUnit
            }
        }

        // Retain at least the largest window requested during this node's lifetime
        // so narrowing then re-widening the timeframe via msg.ui_update preserves history.
        let maxRetentionMs = getWindowMs(activeRangeLimit, activeRangeLimitUnit)

        // Internal state
        let segments = [] // Array of { start: number, end: number, state: * }
        let currentState = null // { time: number, state: * }
        let lastTimestamp = null // number | null

        // Persistent state file setup (enabled by default; backwards compatible)
        const persistState = config.persistState !== false
        const safeId = String(node.id).replace(/[^a-zA-Z0-9._-]/g, '_')
        const stateFilePath = (persistState && RED.settings && RED.settings.userDir)
            ? path.join(RED.settings.userDir, 'ui-state-timeline-state', `${safeId}.json`)
            : null

        let persistTimer = null
        let lastDiskWriteTime = 0

        function updateNodeStatus () {
            if (currentState && currentState.state !== null && currentState.state !== undefined) {
                const stateConfig = findStateConfig(activeStates, currentState.state)
                const hexColor = stateConfig && stateConfig.color ? stateConfig.color : '#009933'
                node.status({
                    shape: 'dot',
                    fill: mapHexToStatusFill(hexColor),
                    text: String(currentState.state)
                })
            } else {
                node.status({
                    shape: 'dot',
                    fill: 'grey',
                    text: 'none'
                })
            }
        }

        function writePersistedStateSync () {
            if (!stateFilePath) return
            try {
                fs.mkdirSync(path.dirname(stateFilePath), { recursive: true })
                const payload = JSON.stringify({
                    version: 1,
                    segments,
                    currentState,
                    lastTimestamp
                })
                const tmpPath = `${stateFilePath}.tmp`
                fs.writeFileSync(tmpPath, payload, 'utf8')
                try {
                    fs.renameSync(tmpPath, stateFilePath)
                } catch (_renameErr) {
                    fs.writeFileSync(stateFilePath, payload, 'utf8')
                    try {
                        if (fs.existsSync(tmpPath)) {
                            fs.unlinkSync(tmpPath)
                        }
                    } catch (_cleanupErr) {
                        // Ignore temp cleanup error
                    }
                }
                lastDiskWriteTime = Date.now()
            } catch (err) {
                node.warn(`Failed to persist timeline state: ${err.message}`)
            }
        }

        function schedulePersist (immediate) {
            if (!stateFilePath) return
            if (immediate) {
                if (persistTimer) {
                    clearTimeout(persistTimer)
                    persistTimer = null
                }
                persistTimer = setTimeout(() => {
                    persistTimer = null
                    writePersistedStateSync()
                }, 250)
            } else if (Date.now() - lastDiskWriteTime >= 30000) {
                if (!persistTimer) {
                    persistTimer = setTimeout(() => {
                        persistTimer = null
                        writePersistedStateSync()
                    }, 250)
                }
            }
        }

        function loadPersistedState () {
            if (!stateFilePath) return null
            try {
                if (!fs.existsSync(stateFilePath)) return null
                const raw = fs.readFileSync(stateFilePath, 'utf8')
                const parsed = JSON.parse(raw)
                if (!parsed || !Array.isArray(parsed.segments)) return null
                const restoredSegments = parsed.segments
                    .map(seg => ({
                        start: new Date(seg.start).getTime(),
                        end: new Date(seg.end).getTime(),
                        state: seg.state
                    }))
                    .filter(seg => !isNaN(seg.start) && !isNaN(seg.end) && seg.state !== undefined)
                return {
                    segments: restoredSegments,
                    currentState: parsed.currentState || null,
                    lastTimestamp: typeof parsed.lastTimestamp === 'number' ? parsed.lastTimestamp : null
                }
            } catch (err) {
                node.warn(`Failed to load persisted timeline state: ${err.message}`)
                return null
            }
        }

        function deletePersistedState () {
            if (!stateFilePath) return
            try {
                if (fs.existsSync(stateFilePath)) {
                    fs.unlinkSync(stateFilePath)
                }
                const tmpPath = `${stateFilePath}.tmp`
                if (fs.existsSync(tmpPath)) {
                    fs.unlinkSync(tmpPath)
                }
            } catch (err) {
                node.warn(`Failed to remove persisted timeline state: ${err.message}`)
            }
        }

        // Restore previous state from disk file first, then fallback to in-memory datastore
        const persisted = loadPersistedState()
        if (persisted) {
            segments = filterSegmentsByWindowMs(persisted.segments, maxRetentionMs)
            if (segments.length > 0) {
                const lastSegment = segments[segments.length - 1]
                currentState = {
                    time: lastSegment.end !== undefined ? lastSegment.end : lastSegment.start,
                    state: lastSegment.state
                }
                lastTimestamp = typeof persisted.lastTimestamp === 'number'
                    ? persisted.lastTimestamp
                    : currentState.time
            } else {
                currentState = null
                lastTimestamp = null
            }
        } else if (base.stores?.data && typeof base.stores.data.get === 'function') {
            const lastMsg = base.stores.data.get(node.id)
            if (lastMsg && lastMsg.payload && Array.isArray(lastMsg.payload.stateData)) {
                segments = filterSegmentsByWindowMs(
                    lastMsg.payload.stateData.map(seg => ({
                        start: new Date(seg.start).getTime(),
                        end: new Date(seg.end).getTime(),
                        state: seg.state
                    })),
                    maxRetentionMs
                )
                if (segments.length > 0) {
                    const lastSegment = segments[segments.length - 1]
                    currentState = {
                        time: lastSegment.end !== undefined ? lastSegment.end : lastSegment.start,
                        state: lastSegment.state
                    }
                    lastTimestamp = currentState.time
                }
            }
        }

        // Populate Dashboard datastore with restored data so widget-load serves it after restart
        if (segments.length > 0) {
            const activeWindowMs = getWindowMs(activeRangeLimit, activeRangeLimitUnit)
            const displayed = filterSegmentsByWindowMs(segments, activeWindowMs)
            if (base.stores?.data && typeof base.stores.data.save === 'function') {
                base.stores.data.save(base, node, {
                    payload: {
                        stateData: formatSegmentsForOutput(displayed)
                    }
                })
            }
            updateNodeStatus()
        }

        // Live update timer management
        let intervalId = null

        function tickLiveUpdate () {
            if (segments.length === 0 && !currentState) {
                return
            }
            const now = Date.now()
            if (currentState && segments.length > 0 && stateValuesEqual(segments[segments.length - 1].state, currentState.state)) {
                segments[segments.length - 1].end = now
                currentState.time = now
                lastTimestamp = now
            }

            segments = filterSegmentsByWindowMs(segments, maxRetentionMs)
            if (segments.length === 0) {
                currentState = null
                lastTimestamp = null
                updateNodeStatus()
            }

            const activeWindowMs = getWindowMs(activeRangeLimit, activeRangeLimitUnit)
            const displayed = filterSegmentsByWindowMs(segments, activeWindowMs)
            const syncMsg = {
                payload: {
                    stateData: formatSegmentsForOutput(displayed)
                }
            }
            base.stores.data.save(base, node, syncMsg)
            base.emit('widget-sync:' + node.id, syncMsg, node, null)
            schedulePersist(false)
        }

        function startLiveUpdateTimer () {
            if (intervalId) {
                clearInterval(intervalId)
                intervalId = null
            }
            if (liveUpdate) {
                intervalId = setInterval(tickLiveUpdate, liveUpdateInterval * 1000)
            }
        }

        startLiveUpdateTimer()

        // Clean up timer and flush or delete persisted state on node close
        node.on('close', function (removed, done) {
            let isRemoved = removed
            let callback = done
            if (typeof removed === 'function') {
                callback = removed
                isRemoved = false
            }

            if (intervalId) {
                clearInterval(intervalId)
                intervalId = null
            }
            if (persistTimer) {
                clearTimeout(persistTimer)
                persistTimer = null
            }

            if (isRemoved) {
                deletePersistedState()
            } else if (persistState) {
                writePersistedStateSync()
            }

            if (typeof callback === 'function') {
                callback()
            }
        })

        /**
         * Processes a single state input, updating the current state and adding completed segments
         * to the `segments` array.
         *
         * @param {object} data - The input data object.
         * @param {number} data.time - The timestamp of the state occurrence (milliseconds).
         * @param {*} data.state - The state value at the given time.
         * @returns {boolean} - Whether the input was accepted.
         */
        function processSingleInput (data) {
            const { time, state } = data
            if (typeof time !== 'number' || isNaN(time) || state === undefined || state === null || String(state).trim() === '') {
                node.error('Invalid input: "time" must be a number and "state" must be provided and non-empty.')
                return false
            }

            if (lastTimestamp !== null) {
                if (time < lastTimestamp) {
                    node.error(`Timestamp ${time} is earlier than the last processed timestamp ${lastTimestamp}. Input ignored.`)
                    return false
                }
                if (time === lastTimestamp && currentState && stateValuesEqual(state, currentState.state)) {
                    node.debug(`Ignoring duplicate state '${state}' at identical timestamp ${time}.`)
                    return false
                }
            }

            if (activeStates.length > 0 && !findStateConfig(activeStates, state)) {
                const allowedLabels = activeStates.map(s => s.value).join(', ')
                node.error(`Invalid state '${state}' provided at time ${time}. Allowed values are: ${allowedLabels}. Input ignored.`)
                return false
            }

            const lastSegment = segments.length > 0 ? segments[segments.length - 1] : null

            if (lastSegment && stateValuesEqual(state, lastSegment.state)) {
                if (time >= lastSegment.end) {
                    lastSegment.end = time
                    node.debug(`State '${state}' continued. Updated end time to ${time}.`)
                } else {
                    node.error(`Received same state '${state}' at time ${time}, which is before the current segment end time ${lastSegment.end}. Ignoring update.`)
                    return false
                }
            } else {
                if (lastSegment && time < lastSegment.end) {
                    node.error(`Cannot start new state '${state}' at time ${time} because it's before the previous segment ended at ${lastSegment.end}. Ignoring message.`)
                    return false
                }
                if (lastSegment) {
                    lastSegment.end = time
                    node.debug(`Finalized previous segment (state '${lastSegment.state}') end time to ${time}.`)
                }
                segments.push({
                    start: time,
                    end: time,
                    state
                })
                node.debug(`New state '${state}' started. Added new segment starting at ${time}.`)
            }

            lastTimestamp = time
            return true
        }

        /**
         * Processes an array of state inputs, returning validated segments within retention window.
         * @param {Array} array - Array of { time, state }
         * @returns {Array|null} - Segments array, or null if input is invalid
         */
        function processArrayInput (array) {
            if (!Array.isArray(array) || !array.every(item => item && typeof item.time === 'number' && !isNaN(item.time) && item.state !== undefined && item.state !== null && String(item.state).trim() !== '')) {
                node.error('Invalid array input: All items must have time (number) and non-empty state.')
                return null
            }

            const sorted = array.slice().sort((a, b) => a.time - b.time)
            const newSegments = []
            let lastSegment = null
            let lastTimestampLocal = null

            for (const item of sorted) {
                const { time, state } = item

                if (lastTimestampLocal !== null) {
                    if (time < lastTimestampLocal) {
                        node.error(`Timestamp ${time} is earlier than the last processed timestamp ${lastTimestampLocal}. Input ignored.`)
                        continue
                    }
                    if (time === lastTimestampLocal && lastSegment && stateValuesEqual(state, lastSegment.state)) {
                        node.debug(`Ignoring duplicate state '${state}' at identical timestamp ${time} in array.`)
                        continue
                    }
                }

                if (activeStates.length > 0 && !findStateConfig(activeStates, state)) {
                    const allowedLabels = activeStates.map(s => s.value).join(', ')
                    node.error(`Invalid state '${state}' provided at time ${time} in array. Allowed values are: ${allowedLabels}. Input ignored.`)
                    continue
                }

                if (lastSegment && stateValuesEqual(state, lastSegment.state)) {
                    if (time >= lastSegment.end) {
                        lastSegment.end = time
                        node.debug(`State '${state}' continued in array. Updated end time to ${time}.`)
                    } else {
                        node.error(`Received same state '${state}' at time ${time} in array, which is before the current segment end time ${lastSegment.end}. Ignoring update.`)
                        continue
                    }
                } else {
                    if (lastSegment && time < lastSegment.end) {
                        node.error(`Cannot start new state '${state}' at time ${time} in array because it's before the previous segment ended at ${lastSegment.end}. Ignoring message.`)
                        continue
                    }
                    if (lastSegment) {
                        lastSegment.end = time
                        node.debug(`Finalized previous segment (state '${lastSegment.state}') end time to ${time} in array.`)
                    }
                    const newSegment = {
                        start: time,
                        end: time,
                        state
                    }
                    newSegments.push(newSegment)
                    lastSegment = newSegment
                    node.debug(`New state '${state}' started in array. Added new segment starting at ${time}.`)
                }
                lastTimestampLocal = time
            }

            const retained = filterSegmentsByWindowMs(newSegments, maxRetentionMs)
            if (retained.length > 0) {
                const lastRetained = retained[retained.length - 1]
                lastTimestamp = lastRetained.end !== undefined ? lastRetained.end : lastRetained.start
            } else {
                lastTimestamp = null
            }
            return retained
        }

        // Event handlers for Dashboard 2.0 registration
        const evts = {
            onAction: true,
            onInput: function (msg, send) {
                try {
                    const updates = msg.ui_update
                    let rangeChanged = false
                    let timerNeedsRestart = false
                    let statesChanged = false

                    if (updates && typeof updates === 'object') {
                        if (typeof updates.label !== 'undefined') {
                            base.stores.state.set(base, node, msg, 'label', updates.label)
                        } else if (typeof updates.title !== 'undefined') {
                            base.stores.state.set(base, node, msg, 'label', updates.title)
                        }

                        if (typeof updates.barHeight !== 'undefined') {
                            const bh = Number(updates.barHeight)
                            if (Number.isFinite(bh) && bh > 0) {
                                base.stores.state.set(base, node, msg, 'barHeight', bh)
                            }
                        }

                        if (Array.isArray(updates.states) && updates.states.length > 0) {
                            const normalizedStates = updates.states.map(s => {
                                const copy = { ...s }
                                if (copy.valueType && typeof copy.value === 'string') {
                                    copy.value = RED.util.evaluateNodeProperty(copy.value, copy.valueType, node)
                                }
                                return copy
                            })
                            activeStates = normalizedStates
                            updates.states = normalizedStates
                            base.stores.state.set(base, node, msg, 'states', normalizedStates)
                            statesChanged = true
                        }

                        if (typeof updates.timelineTimeFormat !== 'undefined') {
                            base.stores.state.set(base, node, msg, 'timelineTimeFormat', updates.timelineTimeFormat)
                        } else if (typeof updates.timeFormat !== 'undefined') {
                            base.stores.state.set(base, node, msg, 'timelineTimeFormat', updates.timeFormat)
                        }

                        if (typeof updates.detailsTimeFormat !== 'undefined') {
                            base.stores.state.set(base, node, msg, 'detailsTimeFormat', updates.detailsTimeFormat)
                        }

                        if (typeof updates.minTimeLabelGap !== 'undefined') {
                            const gap = Number(updates.minTimeLabelGap)
                            if (Number.isFinite(gap) && gap >= 0) {
                                base.stores.state.set(base, node, msg, 'minTimeLabelGap', gap)
                            }
                        }

                        if (typeof updates.showTimeMarkers !== 'undefined') {
                            base.stores.state.set(base, node, msg, 'showTimeMarkers', !!updates.showTimeMarkers)
                        }

                        if (typeof updates.showOnlyStartEndTimes !== 'undefined') {
                            base.stores.state.set(base, node, msg, 'showOnlyStartEndTimes', !!updates.showOnlyStartEndTimes)
                        }

                        if (typeof updates.timeZone !== 'undefined') {
                            base.stores.state.set(base, node, msg, 'timeZone', updates.timeZone)
                        }

                        if (typeof updates.customTimeZone !== 'undefined') {
                            base.stores.state.set(base, node, msg, 'customTimeZone', updates.customTimeZone)
                        }

                        if (typeof updates.outputOnClick !== 'undefined') {
                            base.stores.state.set(base, node, msg, 'outputOnClick', !!updates.outputOnClick)
                        }

                        if (typeof updates.liveUpdate !== 'undefined') {
                            liveUpdate = !!updates.liveUpdate
                            base.stores.state.set(base, node, msg, 'liveUpdate', liveUpdate)
                            timerNeedsRestart = true
                        } else if (typeof updates.updateEndTime !== 'undefined') {
                            liveUpdate = !!updates.updateEndTime
                            base.stores.state.set(base, node, msg, 'liveUpdate', liveUpdate)
                            timerNeedsRestart = true
                        }

                        if (typeof updates.liveUpdateInterval !== 'undefined') {
                            const interval = Number(updates.liveUpdateInterval)
                            if (Number.isFinite(interval) && interval >= 1) {
                                liveUpdateInterval = interval
                                base.stores.state.set(base, node, msg, 'liveUpdateInterval', interval)
                                timerNeedsRestart = true
                            }
                        }

                        if (typeof updates.rangeLimit !== 'undefined') {
                            const limit = Number(updates.rangeLimit)
                            if (Number.isFinite(limit) && limit > 0) {
                                activeRangeLimit = limit
                                base.stores.state.set(base, node, msg, 'rangeLimit', limit)
                                rangeChanged = true
                            }
                        }

                        if (typeof updates.rangeLimitUnit !== 'undefined') {
                            const parsedUnit = parseRangeLimitUnit(updates.rangeLimitUnit)
                            if (parsedUnit) {
                                activeRangeLimitUnit = parsedUnit
                                base.stores.state.set(base, node, msg, 'rangeLimitUnit', String(parsedUnit))
                                rangeChanged = true
                            }
                        }

                        if (timerNeedsRestart) {
                            startLiveUpdateTimer()
                        }
                        if (rangeChanged) {
                            maxRetentionMs = Math.max(maxRetentionMs, getWindowMs(activeRangeLimit, activeRangeLimitUnit))
                        }
                    }

                    const payload = msg.payload
                    if (payload === null || typeof payload === 'undefined') {
                        if (updates && typeof updates === 'object') {
                            if (rangeChanged) {
                                const activeWindowMs = getWindowMs(activeRangeLimit, activeRangeLimitUnit)
                                const displayed = filterSegmentsByWindowMs(segments, activeWindowMs)
                                msg.payload = {
                                    stateData: formatSegmentsForOutput(displayed)
                                }
                                base.stores.data.save(base, node, msg)
                            }
                            if (statesChanged) {
                                updateNodeStatus()
                            }
                            return
                        }
                        msg._timelineInvalid = true
                        node.error('No payload provided in message', msg)
                        return
                    }

                    let processedInput = false

                    if (Array.isArray(payload)) {
                        if (payload.length === 0) {
                            segments = []
                            currentState = null
                            lastTimestamp = null
                            processedInput = true
                        } else {
                            const result = processArrayInput(payload)
                            if (result === null) {
                                msg._timelineInvalid = true
                                return
                            }
                            segments = result
                            processedInput = true
                        }
                    } else if (
                        typeof payload === 'object' &&
                        payload !== null &&
                        payload.state !== undefined &&
                        payload.state !== null &&
                        String(payload.state).trim() !== ''
                    ) {
                        const time = payload.time !== undefined ? payload.time : Date.now()
                        if (!processSingleInput({ time, state: payload.state })) {
                            msg._timelineInvalid = true
                            return
                        }
                        processedInput = true
                    } else if (
                        (
                            typeof payload === 'string' ||
                            typeof payload === 'number' ||
                            typeof payload === 'boolean'
                        ) &&
                        String(payload).trim() !== ''
                    ) {
                        if (activeStates.length > 0) {
                            const matchedState = findStateConfig(activeStates, payload)
                            if (!matchedState) {
                                const allowedLabels = activeStates.map(s => s.value).join(', ')
                                msg._timelineInvalid = true
                                node.error(`Invalid state '${payload}' provided. Allowed values are: ${allowedLabels}. Input ignored.`, msg)
                                return
                            }
                            const expectedType = matchedState.valueType
                            let typeOk = true
                            switch (expectedType) {
                            case 'str':
                                typeOk = typeof payload === 'string'
                                break
                            case 'num':
                                typeOk = typeof payload === 'number'
                                break
                            case 'bool':
                                typeOk = typeof payload === 'boolean'
                                break
                            default:
                                typeOk = true
                            }
                            if (!typeOk) {
                                msg._timelineInvalid = true
                                node.error(`State value '${payload}' is not of expected type '${expectedType}'. Input ignored.`, msg)
                                return
                            }
                        }

                        if (!processSingleInput({ time: Date.now(), state: payload })) {
                            msg._timelineInvalid = true
                            return
                        }
                        processedInput = true
                    } else {
                        msg._timelineInvalid = true
                        node.error('Invalid payload format. Expected object with time/state, an array of such objects, or a non-empty string/number/boolean.', msg)
                        return
                    }

                    if (processedInput) {
                        segments = filterSegmentsByWindowMs(segments, maxRetentionMs)

                        if (segments.length > 0) {
                            const lastSegment = segments[segments.length - 1]
                            currentState = {
                                time: lastSegment.end !== undefined ? lastSegment.end : lastSegment.start,
                                state: lastSegment.state
                            }
                        } else {
                            currentState = null
                            lastTimestamp = null
                        }

                        const activeWindowMs = getWindowMs(activeRangeLimit, activeRangeLimitUnit)
                        const displayed = filterSegmentsByWindowMs(segments, activeWindowMs)
                        msg.payload = {
                            stateData: formatSegmentsForOutput(displayed)
                        }

                        updateNodeStatus()
                        base.stores.data.save(base, node, msg)
                        schedulePersist(true)
                        send(msg)
                    }
                } catch (err) {
                    msg._timelineInvalid = true
                    node.error(`Error processing message: ${err.message}`, msg)
                    node.status({
                        shape: 'ring',
                        fill: 'red',
                        text: 'error'
                    })
                }
            }
        }

        // Register the node with Dashboard 2.0
        group.register(node, config, evts)
    }

    RED.nodes.registerType('ui-state-timeline', StateTimelineNode)
}
