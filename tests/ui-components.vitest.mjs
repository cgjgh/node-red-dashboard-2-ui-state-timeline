import { mountD2Widget } from '@cgjgh/node-red-dashboard-2-test-kit/vue'
import { describe, expect, it } from 'vitest'
import { createStore } from 'vuex'

import UIStateTimeline from '../ui/components/UIStateTimeline.vue'

describe('UIStateTimeline component', () => {
    it('renders state segments, legend items, and time markers', async () => {
        const now = Date.now()
        const stateData = [
            { start: new Date(now - 3600000).toISOString(), end: new Date(now - 1800000).toISOString(), state: 'idle' },
            { start: new Date(now - 1800000).toISOString(), end: new Date(now).toISOString(), state: 'run' }
        ]

        const widgetProps = {
            label: 'Press Line 1',
            barHeight: 32,
            showTimeMarkers: true,
            showOnlyStartEndTimes: true,
            outputOnClick: true,
            states: [
                { label: 'Running', value: 'run', valueType: 'str', color: '#22c55e' },
                { label: 'Idle', value: 'idle', valueType: 'str', color: '#94a3b8' }
            ]
        }

        const store = createStore({
            modules: {
                data: {
                    namespaced: true,
                    state: () => ({
                        messages: {
                            'tl-ui-1': { payload: { stateData } }
                        }
                    }),
                    mutations: {
                        bind (state, payload) {
                            state.messages[payload.widgetId] = payload.msg
                        }
                    }
                }
            }
        })

        const { wrapper, actions, unmount } = mountD2Widget(UIStateTimeline, {
            id: 'tl-ui-1',
            props: widgetProps,
            global: {
                plugins: [store],
                mocks: {
                    getProperty: (key) => widgetProps[key],
                    updateDynamicProperty: (key, val) => {
                        if (val !== undefined) widgetProps[key] = val
                    }
                },
                stubs: {
                    'v-container': { template: '<div><slot /></div>' },
                    'v-spacer': { template: '<div />' },
                    'v-menu': { template: '<div><slot name="activator" :props="{}" /><slot /></div>' },
                    'v-card': { template: '<div><slot /></div>' },
                    'v-card-title': { template: '<div><slot /></div>' },
                    'v-card-text': { template: '<div><slot /></div>' },
                    'v-list': { template: '<div><slot /></div>' },
                    'v-list-item': { template: '<div><slot /></div>' },
                    'v-list-item-title': { template: '<div><slot /></div>' },
                    'v-list-item-subtitle': { template: '<div><slot /></div>' }
                }
            }
        })

        expect(wrapper.text()).toContain('Press Line 1')
        expect(wrapper.findAll('.timeline-segment').length).toBe(2)
        expect(wrapper.findAll('.legend-item').length).toBe(2)
        expect(wrapper.findAll('.time-marker').length).toBeGreaterThanOrEqual(2)

        await wrapper.find('.timeline-segment').trigger('click')
        expect(actions().length).toBe(1)
        unmount()
    })
})
