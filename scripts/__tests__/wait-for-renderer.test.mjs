import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import test from 'node:test'
import rendererWaiter from '../wait-for-renderer.js'

const { waitForRenderer } = rendererWaiter

test('waits until webpack has emitted the renderer bundle', async (context) => {
  let requests = 0
  const server = createServer((_request, response) => {
    requests += 1
    response.statusCode = requests === 1 ? 503 : 200
    if (requests > 1) response.setHeader('content-type', 'application/javascript')
    response.end()
  })
  context.after(() => new Promise((resolve) => server.close(resolve)))
  await new Promise((resolve) => server.listen(0, resolve))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')

  await waitForRenderer({ host: 'localhost', port: address.port, timeoutMs: 1000, intervalMs: 1 })

  assert.ok(requests >= 2)
})
