const http = require('node:http')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function probeRenderer(host, port) {
  return new Promise((resolve) => {
    const request = http.request({ hostname: host, port, path: '/renderer.dev.js', method: 'HEAD' }, (response) => {
      response.resume()
      resolve(response.statusCode === 200 && response.headers['content-type']?.startsWith('application/javascript'))
    })

    request.setTimeout(2000, () => request.destroy())
    request.on('error', () => resolve(false))
    request.end()
  })
}

async function waitForRenderer({ host = 'localhost', port = 1313, timeoutMs = 120000, intervalMs = 250 } = {}) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await probeRenderer(host, port)) return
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
