import http from 'k6/http';
import { check } from 'k6';

const SUT = __ENV.SUT || 'http://localhost:8080';

export const options = {
    discardResponseBodies: true,
    scenarios: {
        glyph_load: {
            executor: 'ramping-arrival-rate',
            startRate: 1000,
            timeUnit: '1s',
            stages: [
                // { target: 16000, duration: '20s' }, { target: 16000, duration: '40s' },
                // { target: 20000, duration: '20s' }, { target: 20000, duration: '40s' },
                // { target: 24000, duration: '20s' }, { target: 24000, duration: '40s' },
                // { target: 26000, duration: '20s' }, { target: 26000, duration: '40s' },
                // { target: 28000, duration: '20s' }, { target: 28000, duration: '40s' },
                { target: 30000, duration: '20s' }, { target: 30000, duration: '40s' },
                { target: 32000, duration: '20s' }, { target: 32000, duration: '40s' },
                { target: 34000, duration: '20s' }, { target: 34000, duration: '40s' },
            ],
            preAllocatedVUs: 1600,
            maxVUs: 2400,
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
