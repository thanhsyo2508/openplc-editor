const http = require('node:http')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function probeRenderer(host, port, timeoutMs) {
  return new Promise((resolve) => {
    const request = http.request({ hostname: host, port, path: '/renderer.dev.js', method: 'HEAD' }, (response) => {
      response.resume()
      if (response.statusCode === 503) {
        resolve({ ready: false })
        return
      }
      const contentType = response.headers['content-type'] || ''
      const ready = response.statusCode === 200 && /^(application|text)\/javascript\b/i.test(contentType)
      resolve({ ready, error: ready ? undefined : `Renderer returned HTTP ${response.statusCode} (${contentType || 'unknown content type'}).` })
    })

    // webpack-dev-middleware holds this request open until the first bundle is compiled.
    request.setTimeout(timeoutMs, () => request.destroy())
    request.on('error', () => resolve({ ready: false }))
    request.end()
  })
}

async function waitForRenderer({ host = 'localhost', port = 1313, timeoutMs = 120000, intervalMs = 250 } = {}) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const probe = await probeRenderer(host, port, deadline - Date.now())
    if (probe.ready) return
    if (probe.error) throw new Error(probe.error)
    await sleep(intervalMs)
  }

  throw new Error(`Renderer did not become ready at http://${host}:${port}/renderer.dev.js within ${timeoutMs} ms.`)
}

if (require.main === module) {
  waitForRenderer({ port: Number(process.env.PORT) || 1313 }).then(
    () => console.log('Renderer is ready; starting Electron.'),
    (error) => {
      console.error(error.message)
      process.exitCode = 1
    },
  )
}

module.exports = { waitForRenderer }
