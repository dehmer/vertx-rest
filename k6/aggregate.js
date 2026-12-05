#!/usr/bin/env node
import fs from 'node:fs'

const workers = ["hydrogen", "beryllium", "k6-pi-1", "k6-pi-2"]

// const handlers = {
//   counter: (acc, key, value) => {
//     console.log("counter", key, JSON.stringify(value, null, 2))
//     return acc
//   },
//   trend: (acc, key, value) => acc,
//   gauge: (acc, key, value) => acc,
//   rate: (acc, key, value) => acc,
// }

const handlers = {

  // Per type aggregation =>

  counter: (acc, key, value) => {
    // Sum counts and rates across all worker entries
    const { contains, entries } = value
    const count = entries.reduce((sum, e) => sum + (e.values.count || 0), 0)
    const rate = entries.reduce((sum, e) => sum + (e.values.rate || 0), 0)
    acc[key] = { type: 'counter', contains, count, rate }
    return acc
  },

  rate: (acc, key, value) => {
    // For rates (like http_req_failed), aggregate passes/fails if present, or average the rate
    const { contains, entries } = value
    const totalPasses = entries.reduce((sum, e) => sum + (e.values.passes || 0), 0);
    const totalFails = entries.reduce((sum, e) => sum + (e.values.fails || 0), 0);
    const totalValue = totalPasses + totalFails;

    const overallRate = totalValue > 0 ? totalFails / totalValue : entries.reduce((sum, e) => sum + e.values.rate, 0) / entries.length;

    acc[key] = {
      type: 'rate',
      contains,
      values: { rate: overallRate, passes: totalPasses, fails: totalFails }
    };
    return acc;
  },

  trend: (acc, key, value) => {
    // For trends (latencies), take the global min, global max, and average of the avgs
    const { contains, entries } = value
    const mins = entries.map(e => e.values.min).filter(v => v !== undefined)
    const maxs = entries.map(e => e.values.max).filter(v => v !== undefined)
    const avgs = entries.map(e => e.values.avg).filter(v => v !== undefined)

    acc[key] = {
      type: 'trend',
      contains,
      values: {
        min: mins.length ? Math.min(...mins) : null,
        max: maxs.length ? Math.max(...maxs) : null,
        avg: avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : null,
        // Retain per-worker breakdown for percentiles since strict math requires raw samples
        "p(95)": entries.map(e => e.values['p(95)']),
      }
    }

    return acc
  },

  gauge: (acc, key, value) => {
    const { contains, entries } = value
    const values = entries.map(e => e.values.value).filter(v => v !== undefined)
    acc[key] = {
      type: 'gauge',
      contains,
      values: {
        value: values.length ? values[values.length - 1] : null,
        min: values.length ? Math.min(...values) : null,
        max: values.length ? Math.max(...values) : null,
      }
    }

    return acc
  },

  // Per metric aggregation =>

  vus: (acc, key, value) => {
    const { entries } = value

    acc[key] = entries.reduce((acc, e) => {
      acc.min.push(e.values.min)
      acc.max.push(e.values.max)
      acc.value.push(e.values.value)
      return acc
    }, { min: [], max: [], value: []})

    return acc
  },

  vus_max: (acc, key, value) => {
    // TODO: dry - "vus"
    const { entries } = value

    acc[key] = entries.reduce((acc, e) => {
      acc.min.push(e.values.min)
      acc.max.push(e.values.max)
      acc.value.push(e.values.value)
      return acc
    }, { min: [], max: [], value: []})

    return acc
  }
}

const collect = (acc, metrics) => {
  return Object.entries(metrics).reduce((acc, [key, metric]) => {
    const { type, contains, ...rest } = metric
    acc[key] = acc[key] || { type, contains, entries: [] }
    acc[key].entries.push(rest)
    return acc
  }, acc)
}

const format = aggregated => {

    const iterations = aggregated['iterations'] || {}
    const droppedIterations = aggregated['dropped_iterations'] || { count: 0, rate: 'N/A' }
    const dataSent = aggregated['data_sent']
    const dataReceived = aggregated['data_received']
    const vus = aggregated['vus']
    const vusMax = aggregated['vus_max']

    const httpReqs = aggregated['http_reqs'] || {}
    const httpReqDuration = aggregated['http_req_duration'] || {}

  return `
         /\\      Grafana   /‾‾/
    /\\  /  \\     |\\  __   /  /
   /  \\/    \\    | |/ /  /   ‾‾\\
  /          \\   |   (  |  (‾)  |
 / __________ \\  |_|\\_\\  \\_____/


█ AGGREGATED k6 SUMMARY (Distributed)

  ITERATIONS
  total............: ${iterations.count}, rate: ${Math.round(iterations.rate)}/s
  dropped..........: ${droppedIterations.count}, rate: ${droppedIterations.rate}/s

  DATA
  send.............: ${dataSent.count}, rate: ${dataSent.rate}s
  received.........: ${dataReceived.count}, rate: ${dataReceived.rate}s

  VUs
  workers..........: ${workers.join(", ")}
  vus/min..........: ${vus.min.join(", ")}
  vus/max..........: ${vus.max.join(", ")}
  vus/value........: ${vus.value.join(", ")}
  vus_max/min......: ${vusMax.min.join(", ")}
  vus_max/max......: ${vusMax.max.join(", ")}
  vus_max/value....: ${vusMax.value.join(", ")}

  REQUESTS
  workers..........: ${workers.join(", ")}
  total............: ${httpReqs.count}, rate: ${httpReqs.rate}/s
  duration.........: min: ${httpReqDuration.values.min}ms, max: ${httpReqDuration.values.max}ms, avg: ${httpReqDuration.values.avg}ms
  p(95) / worker...: ${httpReqDuration.values["p(95)"].map(x => `${Math.round(x)}ms`).join(', ') }
`
}

const summaries = workers.map(name => {
  const content = fs.readFileSync(`reports/${name}.json`, "utf8")
  const { metrics } = JSON.parse(content) // drop ...rest
  return metrics
})

const collected = summaries.reduce(collect, {})
const aggregated = Object.entries(collected).reduce((acc, [key, value]) => {
  const { type } = value
  if (handlers[key]) return handlers[key](acc, key, value)
  else return handlers[type](acc, key, value)
}, {})

// console.log(JSON.stringify(aggregated, null, 4))
console.log(format(aggregated))
