import http from 'k6/http';
import { check } from 'k6';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.1.0/index.js';

const SUT = __ENV.SUT || 'http://localhost:8080';

export const options = {
    discardResponseBodies: true,
    scenarios: {
        glyph_load: {
            executor: 'ramping-arrival-rate',
            startRate: 10000,
            timeUnit: '1s',
            stages: [
                { target: 30000, duration: '10s' },
                { target: 35000, duration: '10s' },
                { target: 40000, duration: '10s' },
                { target: 45000, duration: '10s' },
                { target: 50000, duration: '30s' },
            ],
            preAllocatedVUs: 6000,
            maxVUs: 6000,
        },
    },

    thresholds: {
        http_req_failed: ['rate<0.01'],
        http_req_duration: [
          'p(95)<150', // ms
          'p(99)<200', // ms
        ],
        checks: ['rate>0.99'],
    },
};

export default function () {
    const res = http.get(`${SUT}/glyph`);

    check(res, {
        'status is 200': r => r.status === 200,
        'content type is JSON': r =>
            r.headers['Content-Type']?.includes('application/json'),
    });
}

export function handleSummary(data) {
    return {
        // Preserves your existing text output (redirected to report.txt in Ansible)
        'stdout': textSummary(data, { indent: ' ', enableColors: false }),

        // Writes the full metrics object as JSON to the current working directory
        'summary.json': JSON.stringify(data, null, 2),
    };
}
