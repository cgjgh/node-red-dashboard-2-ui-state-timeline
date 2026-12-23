import { createD2VitestConfig } from '@cgjgh/node-red-dashboard-2-test-kit/vue'

export default createD2VitestConfig({
    cwd: process.cwd(),
    test: {
        include: ['tests/**/*.vitest.mjs']
    }
})
