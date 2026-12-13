<template>
    <v-container>
        <div ref="timelineContainer" class="history-timeline">
            <div class="ui-state-timeline">
                <label v-if="label" ref="title" class="nrdb-ui-state-timeline-title">{{ label }}</label>
                <v-spacer />
                <div class="legend">
                    <span v-for="stateValue in uniqueStates" :key="stateValue" class="legend-item">
                        <span class="color-box" :style="{ backgroundColor: getColor(stateValue) }" />
                        <span
                            :style="{
                                color: `var(--v-theme-on-group-background)`,
                                opacity: 0.5
                            }"
                        >
                            {{ getStateLabel(stateValue) }}
                        </span>
                    </span>
                </div>
            </div>
            <div
                v-if="stateData.length > 0" ref="timelineBar" class="timeline-bar"
                :style="{ height: barHeight + 'px' }"
            >
                <v-menu
                    v-for="(segment, index) in stateData"
                    :key="index"
                    open-on-hover
                    open-on-click
                    :close-delay="100"
                    :open-delay="200"
                    location="bottom"
                    transition="scale-transition"
                    offset="10"
                >
                    <template #activator="{ props: menuProps }">
                        <div
                            v-bind="menuProps"
                            class="timeline-segment"
                            :style="{ width: getWidth(segment) + '%', backgroundColor: getColor(segment.state) }"
                            @click="onSegmentClick(segment, index)"
                        />
                    </template>
                    <v-card class="pa-0 details-card" width="fit-content" style="display: inline-block; background: rgb(var(--v-theme-surface)) !important;">
                        <v-card-title class="text-caption pa-1">
                            {{ getStateLabel(segment.state) }}
                        </v-card-title>
                        <v-card-text class="pa-0">
                            <v-list density="compact" color="">
                                <v-list-item>
                                    <v-list-item-title class="text-caption">Start:</v-list-item-title>
                                    <v-list-item-subtitle class="text-body-2">
                                        {{ formatTime(new Date(segment.start), detailsTimeFormat) }}
                                    </v-list-item-subtitle>
                                </v-list-item>
                                <v-list-item>
                                    <v-list-item-title class="text-caption">End:</v-list-item-title>
                                    <v-list-item-subtitle class="text-body-2">
                                        {{ formatTime(new Date(segment.end), detailsTimeFormat) }}
                                    </v-list-item-subtitle>
                                </v-list-item>
                                <v-list-item>
                                    <v-list-item-title class="text-caption">Duration:</v-list-item-title>
                                    <v-list-item-subtitle class="text-body-2">
                                        {{ getFormattedDuration(segment) }}
                                    </v-list-item-subtitle>
                                </v-list-item>
                            </v-list>
                        </v-card-text>
                    </v-card>
                </v-menu>
            </div>
            <div v-else class="no-data">No history data available</div>

            <div v-if="stateData.length > 0 && showTimeMarkers" class="time-axis">
                <span
                    v-for="(marker, index) in filteredTimeMarkers"
                    :key="index"
                    class="time-marker"
                    :style="{
                        left: marker.position + '%',
                        color: `var(--v-theme-on-group-background)`,
                        borderColor: `var(--v-theme-on-group-background)`,
                        opacity: 0.5
                    }"
                >
                    {{ marker.label }}
                </span>
            </div>
        </div>
    </v-container>
</template>

<script>
import { mapState } from 'vuex'

import { formatDuration, formatTime } from '../utils/time.js'

export default {
    name: 'DBStateTimeline',
    inject: ['$socket', '$dataTracker'],
    props: {
        id: { type: String, required: true },
        props: { type: Object, default: () => ({}) },
        state: { type: Object, default: () => ({}) }
    },
    data () {
        return {
        // No additional data needed
        }
    },
    computed: {
        ...mapState('data', ['messages']),
        stateData () {
            return this.messages[this.id]?.payload?.stateData || []
        },
        label () {
            const lbl = this.getProperty('label')
            if (lbl !== undefined && lbl !== null) {
                return lbl
            }
            const ttl = this.getProperty('title')
            return ttl !== undefined && ttl !== null ? ttl : ''
        },
        barHeight () {
            const val = Number(this.getProperty('barHeight'))
            return val > 0 ? val : 30
        },
        // Timeline time format (for axis/markers)
        timelineTimeFormat () {
            // Configurable via props.timelineTimeFormat, fallback to default
            return this.getProperty('timelineTimeFormat') || 'h:mm A'
        },
        // Details card time format (for popover/details)
        detailsTimeFormat () {
            // Configurable via props.detailsTimeFormat, fallback to default
            return this.getProperty('detailsTimeFormat') || 'M/DD/YY h:mm A'
        },
        minTimeLabelGap () {
            const val = this.getProperty('minTimeLabelGap')
            return val !== undefined && val !== null && val !== '' ? Number(val) : 6
        },
        showTimeMarkers () {
            return this.getProperty('showTimeMarkers') !== undefined
                ? !!this.getProperty('showTimeMarkers')
                : true
        },
        showOnlyStartEndTimes () {
            return this.showTimeMarkers && !!this.getProperty('showOnlyStartEndTimes')
        },
        effectiveTimeZone () {
            const tz = this.getProperty('timeZone') || 'browser'
            if (tz === 'server') {
                return this.props.serverTimeZone || 'UTC'
            }
            if (tz === 'custom') {
                return this.getProperty('customTimeZone') || 'browser'
            }
            return tz
        },
        outputOnClick () {
            return !!this.getProperty('outputOnClick')
        },
        stateDefinitions () {
            const statesArray = this.getProperty('states')
            if (Array.isArray(statesArray) && statesArray.length >= 1) {
                return statesArray
            } else {
                console.warn(`State definitions (props.states) for ${this.id} are missing or invalid. Using defaults.`)
                return [
                    { label: 'On', value: 'on', valueType: 'str', color: '#009933' },
                    { label: 'Off', value: 'off', valueType: 'str', color: '#999999' }
                ]
            }
        },
        totalStartMs () {
            return this.stateData.length > 0 ? new Date(this.stateData[0].start).getTime() : null
        },
        totalEndMs () {
            return this.stateData.length > 0 ? new Date(this.stateData[this.stateData.length - 1].end).getTime() : null
        },
        totalDurationMs () {
            if (this.totalEndMs && this.totalStartMs && this.totalEndMs > this.totalStartMs) {
                return this.totalEndMs - this.totalStartMs
            }
            return this.stateData.length > 0 && this.totalEndMs === this.totalStartMs ? 1 : 0
        },
        timeMarkers () {
            if (!this.stateData.length || this.totalDurationMs <= 0) {
                return []
            }
            const markers = []
            const totalStart = this.totalStartMs
            const totalDuration = this.totalDurationMs
            markers.push({
                label: this.formatTime(new Date(totalStart), this.timelineTimeFormat),
                position: 0,
                time: totalStart
            })
            this.stateData.forEach((segment, index) => {
                const segmentEndMs = new Date(segment.end).getTime()
                if (!markers.some(m => m.time === segmentEndMs)) {
                    const position = Math.min(100, Math.max(0, ((segmentEndMs - totalStart) / totalDuration) * 100))
                    markers.push({
                        label: this.formatTime(new Date(segment.end), this.timelineTimeFormat),
                        position,
                        time: segmentEndMs
                    })
                }
            })
            markers.sort((a, b) => a.position - b.position || a.time - b.time)
            const filteredMarkers = []
            const minGapPercentage = Number(this.minTimeLabelGap) >= 0 ? Number(this.minTimeLabelGap) : 6
            let lastAddedMarker = null
            markers.forEach((marker, index) => {
                const isFirst = index === 0
                const isLast = index === markers.length - 1
                if (isFirst) {
                    filteredMarkers.push(marker)
                    lastAddedMarker = marker
                } else {
                    if (!lastAddedMarker) return
                    const gap = marker.position - lastAddedMarker.position
                    if (isLast) {
                        if (gap < minGapPercentage && filteredMarkers.length > 1 && lastAddedMarker !== filteredMarkers[0]) {
                            filteredMarkers.pop()
                        }
                        filteredMarkers.push(marker)
                        lastAddedMarker = marker
                    } else if (gap >= minGapPercentage) {
                        filteredMarkers.push(marker)
                        lastAddedMarker = marker
                    }
                }
            })
            return filteredMarkers
        },
        filteredTimeMarkers () {
            if (!this.showTimeMarkers) {
                return []
            }
            if (this.showOnlyStartEndTimes) {
                if (this.timeMarkers.length === 0) return []
                if (this.timeMarkers.length === 1) return [this.timeMarkers[0]]
                return [this.timeMarkers[0], this.timeMarkers[this.timeMarkers.length - 1]]
            }
            return this.timeMarkers
        },
        uniqueStates () {
            return [...new Set(this.stateData.map(segment => segment.state))]
        }
    },
    created () {
        this.$dataTracker(this.id, this.onInput, null, this.onDynamicProperty, null)
    },
    methods: {
        onInput (msg) {
            if (msg && !msg._timelineInvalid && msg.payload && Array.isArray(msg.payload.stateData)) {
                this.$store.commit('data/bind', {
                    widgetId: this.id,
                    msg
                })
            }
        },
        onDynamicProperty (msg) {
            const updates = msg?.ui_update
            if (!updates) {
                return
            }
            const labelUpdate = updates.label !== undefined ? updates.label : updates.title
            this.updateDynamicProperty('label', labelUpdate)
            this.updateDynamicProperty('barHeight', updates.barHeight)
            this.updateDynamicProperty('states', updates.states)
            const timelineFmt = updates.timelineTimeFormat !== undefined ? updates.timelineTimeFormat : updates.timeFormat
            this.updateDynamicProperty('timelineTimeFormat', timelineFmt)
            this.updateDynamicProperty('detailsTimeFormat', updates.detailsTimeFormat)
            this.updateDynamicProperty('minTimeLabelGap', updates.minTimeLabelGap)
            this.updateDynamicProperty('showTimeMarkers', updates.showTimeMarkers)
            this.updateDynamicProperty('showOnlyStartEndTimes', updates.showOnlyStartEndTimes)
            this.updateDynamicProperty('timeZone', updates.timeZone)
            this.updateDynamicProperty('customTimeZone', updates.customTimeZone)
            this.updateDynamicProperty('outputOnClick', updates.outputOnClick)
        },
        findStateDefinition (stateValue) {
            return this.stateDefinitions.find(def => {
                if (typeof stateValue === 'object' && stateValue !== null && typeof def.value === 'object' && def.value !== null) {
                    return JSON.stringify(def.value) === JSON.stringify(stateValue)
                }
                return def.value === stateValue
            })
        },
        onSegmentClick (segment, index) {
            if (!this.outputOnClick) {
                return
            }
            const startMs = new Date(segment.start).getTime()
            const endMs = new Date(segment.end).getTime()
            const duration = Math.max(0, endMs - startMs)
            const payload = {
                state: segment.state,
                label: this.getStateLabel(segment.state),
                color: this.getColor(segment.state),
                start: new Date(startMs).toISOString(),
                end: new Date(endMs).toISOString(),
                startMs,
                endMs,
                startFormatted: this.formatTime(startMs, this.detailsTimeFormat),
                endFormatted: this.formatTime(endMs, this.detailsTimeFormat),
                duration,
                durationFormatted: this.getFormattedDuration(segment),
                index
            }
            this.$socket.emit('widget-action', this.id, {
                event: 'click',
                payload
            })
        },
        getWidth (segment) {
            const start = new Date(segment.start).getTime()
            const end = new Date(segment.end).getTime()
            if (end <= start || !this.totalDurationMs || this.totalDurationMs <= 0) {
                return 0
            }
            const duration = end - start
            return (duration / this.totalDurationMs) * 100
        },
        getColor (stateValue) {
            const definition = this.findStateDefinition(stateValue)
            return definition ? definition.color : 'grey'
        },
        getStateLabel (stateValue) {
            const definition = this.findStateDefinition(stateValue)
            return definition ? definition.label : stateValue
        },
        /**
         * Format a Date/time value using the provided format string and configured time zone.
         * @param {Date|string|number} input - The date/time to format.
         * @param {string} formatOverride - The format string to use.
         * @returns {string}
         */
        formatTime (input, formatOverride) {
            return formatTime(input, formatOverride || this.timelineTimeFormat || 'HH:mm', this.effectiveTimeZone)
        },
        getFormattedDuration (segment) {
            return formatDuration(segment.start, segment.end)
        }
    }
}
</script>

  <style scoped>
  @import "../stylesheets/ui-state-timeline.css";
  </style>
