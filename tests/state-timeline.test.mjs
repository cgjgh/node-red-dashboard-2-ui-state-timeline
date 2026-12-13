import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { formatDuration, formatTime } from '../ui/utils/time.js'

const require = createRequire(import.meta.url)
const registerStateTimeline = require('../nodes/ui-state-timeline.js')

function createTestHarness (userDir, sharedStores = null) {
    const registeredTypes = {}
    const stores = sharedStores || {
        dataMap: new Map(),
        stateMap: new Map()
    }

    const base = {
        id: 'base-1',
        emitted: [],
        emit (event, msg, wNode, exclude) {
            this.emitted.push({ event, msg, wNode, exclude })
        },
        stores: {
            data: {
                get (id) {
                    const val = stores.dataMap.get(id)
                    return val ? structuredClone(val) : undefined
                },
                save (_base, node, msg) {
                    const cloned = structuredClone(msg)
                    delete cloned.ui_update
                    const prev = stores.dataMap.get(node.id) || {}
                    stores.dataMap.set(node.id, { ...prev, ...cloned })
                },
                clear (id) {
                    stores.dataMap.delete(id)
                }
            },
            state: {
                getAll (id) {
                    return stores.stateMap.get(id)
                },
                getProperty (id, prop) {
                    return stores.stateMap.get(id)?.[prop]
                },
                set (_base, node, _msg, prop, value) {
                    if (!stores.stateMap.has(node.id)) {
                        stores.stateMap.set(node.id, {})
                    }
                    stores.stateMap.get(node.id)[prop] = value
                },
                reset (id) {
                    stores.stateMap.delete(id)
                }
            }
        }
    }

    let registeredEvts = null
    let registeredConfig = null
    let registeredNode = null

    const group = {
        id: 'group-1',
        getBase () {
            return base
        },
        register (node, config, evts) {
            registeredNode = node
            registeredConfig = config
            registeredEvts = evts
        }
    }

    const RED = {
        settings: {
            userDir
        },
        util: {
            evaluateNodeProperty (value, type) {
                switch (type) {
                case 'num':
                    return Number(value)
                case 'bool':
                    return typeof value === 'boolean' ? value : /^true$/i.test(String(value))
                case 'json':
                    return typeof value === 'string' ? JSON.parse(value) : value
                default:
                    return value
                }
            }
        },
        nodes: {
            registerType (typeName, Constructor) {
                registeredTypes[typeName] = Constructor
            },
            createNode (node, config) {
                node.id = config.id
                node.type = config.type || 'ui-state-timeline'
                node._listeners = {}
                node._statuses = []
                node._errors = []
                node._warnings = []
                node.on = function (evt, handler) {
                    if (!node._listeners[evt]) {
                        node._listeners[evt] = []
                    }
                    node._listeners[evt].push(handler)
                }
                node.status = function (s) {
                    node._statuses.push(s)
                }
                node.error = function (err, msg) {
                    node._errors.push({ err, msg })
                }
                node.warn = function (msg) {
                    node._warnings.push(msg)
                }
                node.debug = function () {}
            },
            getNode (id) {
                if (id === 'group-1') return group
                return null
            }
        }
    }

    registerStateTimeline(RED)
    const NodeConstructor = registeredTypes['ui-state-timeline']

    function instantiate (overrides = {}) {
        const config = {
            id: 'timeline-node-1',
            type: 'ui-state-timeline',
            group: 'group-1',
            label: 'Machine State',
            barHeight: 30,
            states: [
                { label: 'On', value: 'on', valueType: 'str', color: '#009933' },
                { label: 'Off', value: 'off', valueType: 'str', color: '#999999' }
            ],
            timelineTimeFormat: 'h:mm A',
            detailsTimeFormat: 'M/DD/YY h:mm:ss A',
            minTimeLabelGap: 6,
            liveUpdate: false,
            liveUpdateInterval: 5,
            rangeLimit: 24,
            rangeLimitUnit: '3600',
            showTimeMarkers: true,
            showOnlyStartEndTimes: true,
            ...overrides
        }
        const instance = new NodeConstructor(config)
        return {
            node: instance,
            config: registeredConfig,
            evts: registeredEvts,
            base,
            stores,
            async sendInput (msg) {
                const sent = []
                await registeredEvts.onInput(msg, m => sent.push(m))
                return sent
            },
            async close (removed = false) {
                const handlers = registeredNode._listeners.close || []
                for (const h of handlers) {
                    await new Promise(resolve => {
                        if (h.length >= 2) {
                            h.call(registeredNode, removed, resolve)
                        } else {
                            h.call(registeredNode, resolve)
                        }
                    })
                }
            }
        }
    }

    return { instantiate, base, stores }
}

test('Issue #2 & #7: formatTime supports seconds, milliseconds, escaped literals, and avoids token collisions', () => {
    const sampleDate = new Date(2025, 5, 2, 16, 5, 9, 42) // June 2, 2025 16:05:09.042 local
    assert.equal(formatTime(sampleDate, 'M/DD/YY h:mm:ss A'), '6/02/25 4:05:09 PM')
    assert.equal(formatTime(sampleDate, 'HH:mm:ss.SSS'), '16:05:09.042')
    assert.equal(formatTime(sampleDate, 'h:m:s a'), '4:5:9 pm')
    assert.equal(formatTime(sampleDate, 'YYYY-MM-DD [at] HH:mm:ss'), '2025-06-02 at 16:05:09')
    assert.equal(formatTime('not-a-date', 'HH:mm:ss'), 'Invalid Time')
})

test('Issue #2 & #7: formatDuration renders sub-second, seconds, minutes, hours, and days accurately', () => {
    const base = 1700000000000
    assert.equal(formatDuration(base, base), '0 seconds')
    assert.equal(formatDuration(base, base + 250), '250 ms')
    assert.equal(formatDuration(base, base + 1000), '1 second')
    assert.equal(formatDuration(base, base + 15000), '15 seconds')
    assert.equal(formatDuration(base, base + 45000), '45 seconds')
    assert.equal(formatDuration(base, base + 60000), '1 minute')
    assert.equal(formatDuration(base, base + 75000), '1 minute 15 seconds')
    assert.equal(formatDuration(base, base + 3600000), '1 hour')
    assert.equal(formatDuration(base, base + 3665000), '1 hour 1 minute 5 seconds')
    assert.equal(formatDuration(base, base + 90061000), '1 day 1 hour 1 minute 1 second')
})

test('Issue #6: formatTime formats deterministically across UTC and IANA time zones', () => {
    const utcTimestamp = Date.UTC(2025, 0, 15, 18, 30, 45) // 2025-01-15T18:30:45Z
    assert.equal(formatTime(utcTimestamp, 'YYYY-MM-DD HH:mm:ss', 'UTC'), '2025-01-15 18:30:45')
    assert.equal(formatTime(utcTimestamp, 'YYYY-MM-DD HH:mm:ss', 'America/New_York'), '2025-01-15 13:30:45')
    assert.equal(formatTime(utcTimestamp, 'YYYY-MM-DD HH:mm:ss', 'Asia/Tokyo'), '2025-01-16 03:30:45')

    const midnightUtc = Date.UTC(2025, 0, 15, 0, 5, 9)
    assert.equal(formatTime(midnightUtc, 'HH:mm:ss', 'UTC'), '00:05:09')

    // Invalid time zone gracefully falls back without throwing
    const fallbackResult = formatTime(utcTimestamp, 'HH:mm:ss', 'Invalid/Zone_Name')
    assert.match(fallbackResult, /^\d{2}:\d{2}:\d{2}$/)
})

test('Issue #1 & #6: Node registration sets onAction=true and attaches serverTimeZone', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-timeline-test-'))
    try {
        const harness = createTestHarness(tmpDir)
        const ctx = harness.instantiate({ outputOnClick: true })
        assert.equal(ctx.evts.onAction, true)
        assert.equal(typeof ctx.config.serverTimeZone, 'string')
        assert.ok(ctx.config.serverTimeZone.length > 0)
        assert.equal(ctx.config.outputOnClick, true)
        await ctx.close(true)
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
    }
})

test('Issue #3 & #5: msg.ui_update updates title/label, barHeight, and all properties with or without payload and sends once', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-timeline-test-'))
    try {
        const harness = createTestHarness(tmpDir)
        const ctx = harness.instantiate()
        const now = Date.now()

        // Combined msg.ui_update + msg.payload (Issue #3 test flow)
        const sent1 = await ctx.sendInput({
            ui_update: { title: 'testing', barHeight: 35 },
            payload: [
                { time: now - 300, state: 'on' },
                { time: now - 20, state: 'off' },
                { time: now - 10, state: 'on' }
            ]
        })

        assert.equal(sent1.length, 1)
        assert.equal(ctx.stores.stateMap.get('timeline-node-1').label, 'testing')
        assert.equal(ctx.stores.stateMap.get('timeline-node-1').barHeight, 35)
        assert.equal(sent1[0].payload.stateData.length, 3)

        // ui_update-only message (no payload) should not error or emit node output
        const sent2 = await ctx.sendInput({
            ui_update: {
                timelineTimeFormat: 'HH:mm:ss',
                detailsTimeFormat: 'YYYY-MM-DD HH:mm:ss',
                minTimeLabelGap: 10,
                showTimeMarkers: false,
                showOnlyStartEndTimes: false,
                timeZone: 'UTC',
                outputOnClick: true
            }
        })

        assert.equal(sent2.length, 0)
        assert.equal(ctx.node._errors.length, 0)
        const dynamicState = ctx.stores.stateMap.get('timeline-node-1')
        assert.equal(dynamicState.timelineTimeFormat, 'HH:mm:ss')
        assert.equal(dynamicState.detailsTimeFormat, 'YYYY-MM-DD HH:mm:ss')
        assert.equal(dynamicState.minTimeLabelGap, 10)
        assert.equal(dynamicState.showTimeMarkers, false)
        assert.equal(dynamicState.showOnlyStartEndTimes, false)
        assert.equal(dynamicState.timeZone, 'UTC')
        assert.equal(dynamicState.outputOnClick, true)

        await ctx.close(true)
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
    }
})

test('Issue #5: Dynamic Time Frame (rangeLimit & rangeLimitUnit) filters immediately without losing retained history', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-timeline-test-'))
    try {
        const harness = createTestHarness(tmpDir)
        const ctx = harness.instantiate({ rangeLimit: 7, rangeLimitUnit: '86400' })
        const now = Date.now()
        const threeDaysMs = 3 * 86400 * 1000
        const twoHoursMs = 2 * 3600 * 1000
        const tenMinMs = 10 * 60 * 1000

        await ctx.sendInput({
            payload: [
                { time: now - threeDaysMs, state: 'off' },
                { time: now - twoHoursMs, state: 'on' },
                { time: now - tenMinMs, state: 'on' }
            ]
        })

        let stored = ctx.stores.dataMap.get('timeline-node-1').payload.stateData
        assert.equal(stored.length, 2)

        // Narrow timeframe to 1 day via string unit name
        const msgNarrow = {
            ui_update: {
                rangeLimit: 1,
                rangeLimitUnit: 'days'
            }
        }
        await ctx.sendInput(msgNarrow)
        assert.equal(ctx.node._errors.length, 0)
        // Old 3-day-ago segment is clipped to start at 1 day ago (still 2 segments: clipped 'off' + 'on')
        const oneDayAgo = now - 86400 * 1000
        assert.equal(msgNarrow.payload.stateData.length, 2)
        assert.ok(new Date(msgNarrow.payload.stateData[0].start).getTime() >= oneDayAgo - 1000)

        // Narrow further to 1 hour -> only 'on' (started 2h ago) remains, clipped to 1h ago
        const msgHour = {
            ui_update: {
                rangeLimit: 1,
                rangeLimitUnit: 'hours'
            }
        }
        await ctx.sendInput(msgHour)
        assert.equal(msgHour.payload.stateData.length, 1)
        assert.equal(msgHour.payload.stateData[0].state, 'on')

        // Re-widen back to 1 week -> full 3-day-old 'off' segment is still intact!
        const msgWiden = {
            ui_update: {
                rangeLimit: 1,
                rangeLimitUnit: 'weeks'
            }
        }
        await ctx.sendInput(msgWiden)
        assert.equal(msgWiden.payload.stateData.length, 2)
        assert.equal(msgWiden.payload.stateData[0].state, 'off')
        assert.equal(new Date(msgWiden.payload.stateData[0].start).getTime(), now - threeDaysMs)

        stored = ctx.stores.dataMap.get('timeline-node-1').payload.stateData
        assert.equal(stored.length, 2)

        await ctx.close(true)
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
    }
})

test('Issue #4: Persistent State survives Node-RED restarts (fresh in-memory stores) and clears on empty array or node removal', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-timeline-test-'))
    try {
        const now = Date.now()
        const harness1 = createTestHarness(tmpDir)
        const ctx1 = harness1.instantiate({ rangeLimit: 24, rangeLimitUnit: '3600' })

        await ctx1.sendInput({ payload: { time: now - 5000, state: 'on' } })
        await ctx1.sendInput({ payload: { time: now - 2000, state: 'off' } })
        await ctx1.close(false) // simulate Node-RED shutdown / restart

        const stateFile = path.join(tmpDir, 'ui-state-timeline-state', 'timeline-node-1.json')
        assert.equal(fs.existsSync(stateFile), true)

        // Create a brand new harness with completely empty in-memory datastore (simulating restart)
        const harness2 = createTestHarness(tmpDir)
        const ctx2 = harness2.instantiate({ rangeLimit: 24, rangeLimitUnit: '3600' })

        const restored = ctx2.stores.dataMap.get('timeline-node-1')
        assert.ok(restored)
        assert.equal(restored.payload.stateData.length, 2)
        assert.equal(restored.payload.stateData[0].state, 'on')
        assert.equal(restored.payload.stateData[1].state, 'off')
        const lastStatus = ctx2.node._statuses[ctx2.node._statuses.length - 1]
        assert.equal(lastStatus.text, 'off')

        // Empty array clears timeline and persisted state
        await ctx2.sendInput({ payload: [] })
        const cleared = ctx2.stores.dataMap.get('timeline-node-1')
        assert.equal(cleared.payload.stateData.length, 0)
        assert.equal(ctx2.node._statuses[ctx2.node._statuses.length - 1].text, 'none')

        // Close with removed=true deletes persisted state file
        await ctx2.close(true)
        assert.equal(fs.existsSync(stateFile), false)
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
    }
})

test('Issue #7: liveUpdateInterval supports 1-second updates and dynamic interval changes', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-timeline-test-'))
    try {
        const harness = createTestHarness(tmpDir)
        const ctx = harness.instantiate({
            liveUpdate: true,
            liveUpdateInterval: 1
        })

        const startTime = Date.now() - 100
        await ctx.sendInput({ payload: { time: startTime, state: 'on' } })

        await new Promise(resolve => setTimeout(resolve, 1250))

        const syncEvents = ctx.base.emitted.filter(e => e.event === 'widget-sync:timeline-node-1')
        assert.ok(syncEvents.length >= 1)
        const updatedSeg = syncEvents[syncEvents.length - 1].msg.payload.stateData[0]
        assert.ok(new Date(updatedSeg.end).getTime() > startTime)

        await ctx.close(true)
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
    }
})
