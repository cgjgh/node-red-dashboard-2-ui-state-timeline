import assert from 'node:assert/strict'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { assertValidD2Package } from '@cgjgh/node-red-dashboard-2-test-kit/bundle'
import { createWidgetHarness } from '@cgjgh/node-red-dashboard-2-test-kit/server'

import registerNode from '../nodes/ui-state-timeline.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function registerWithUtil (RED) {
    if (!RED.util) {
        RED.util = {}
    }
    if (typeof RED.util.evaluateNodeProperty !== 'function') {
        RED.util.evaluateNodeProperty = (value, type) => {
            if (type === 'num') return Number(value)
            if (type === 'bool') return typeof value === 'boolean' ? value : /^true$/i.test(String(value))
            if (type === 'json') return typeof value === 'string' ? JSON.parse(value) : value
            return value
        }
    }
    const origCreateNode = RED.nodes.createNode
    RED.nodes.createNode = (node, config) => {
        origCreateNode(node, config)
        if (typeof node.debug !== 'function') {
            node.debug = () => {}
        }
    }
    return registerNode(RED)
}

describe('ui-state-timeline Dashboard 2.0 contract', () => {
    it('registers, accepts state updates, applies msg.ui_update, and closes cleanly', async () => {
        const h1 = createWidgetHarness(registerWithUtil, 'ui-state-timeline', {
            id: 'timeline-contract-1',
            label: 'Machine State',
            barHeight: 30,
            states: [
                { label: 'Running', value: 'run', valueType: 'str', color: '#22c55e' },
                { label: 'Idle', value: 'idle', valueType: 'str', color: '#94a3b8' }
            ],
            rangeLimit: 24,
            rangeLimitUnit: '3600',
            liveUpdate: false,
            persistState: false
        })

        const now = Date.now()
        h1.input({
            ui_update: { label: 'Line A State', barHeight: 36 },
            payload: [
                { time: now - 60000, state: 'idle' },
                { time: now - 30000, state: 'run' }
            ]
        })

        assert.equal(h1.base.stores.state.getProperty('timeline-contract-1', 'label'), 'Line A State')
        assert.equal(h1.base.stores.state.getProperty('timeline-contract-1', 'barHeight'), 36)
        assert.equal(h1.sent.length, 1, `Expected 1 emitted msg, errors=${JSON.stringify(h1.node._errors || h1.errors)}`)
        assert.equal(h1.sent[0].payload.stateData.length, 2)

        const h2 = h1.redeploy()
        h2.close()
    })

    it('passes assertValidD2Package()', () => {
        const summary = assertValidD2Package(path.resolve(__dirname, '..'))
        assert.equal(summary.valid, true)
        assert.equal(summary.widgets[0].component, 'UIStateTimeline')
    })
})
