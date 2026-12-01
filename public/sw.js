const CACHE_NAME = 'continuum-offline-__BUILD_VERSION__'

// Install the latest application build
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME)

    const response = await fetch('/index.html', {
      cache: 'no-store'
    })

    if (!response.ok) {
      throw new Error('Application cache failed')
    }

    const html = await response.clone().text()

    const assets = [
      ...html.matchAll(
        /(?:src|href)="(\/assets\/[^"]+)"/g
      )
    ].map(match => match[1])

    const files = [...new Set([
      ...assets,
      '/manifest.webmanifest',
      '/icon.svg'
    ])]

    for (const file of files) {
      const url = new URL(file, self.location.origin)

      const assetResponse = await fetch(url.href, {
        cache: 'no-store'
      })

      if (!assetResponse.ok) {
        throw new Error('Failed to cache: ' + file)
      }

      const body = await assetResponse.clone().arrayBuffer()

      if (body.byteLength === 0) {
        throw new Error('Empty cached file: ' + file)
      }

      await cache.put(url.href, assetResponse)
    }

    await cache.put('/index.html', response)

    await self.skipWaiting()
  })())
})

// Remove outdated application caches
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()

    await Promise.all(
      keys
        .filter(key =>
          key.startsWith('continuum-offline-') &&
          key !== CACHE_NAME
        )
        .map(key => caches.delete(key))
    )

    await self.clients.claim()
  })())
})

// Handle application requests
self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)

  // Never cache private API requests
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/api' ||
    request.headers.has('X-Workspace-Key')
  ) {
    return
  }

  // Use latest HTML online, cached HTML offline
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME)

      try {
        const response = await fetch(request, {
          cache: 'no-store'
        })

        if (response.ok) {
          return response
        }
      } catch {
        // Fall back to offline application
      }

      const cached = await cache.match('/index.html', {
        ignoreVary: true
      })

      return cached || new Response(
        'Application unavailable offline',
        { status: 503 }
      )
    })())

    return
  }

  // Restore cached static assets
  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/icon.svg'
  ) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME)

      const cached = await cache.match(
        url.origin + url.pathname,
        {
          ignoreVary: true,
          ignoreSearch: true
        }
      )

      if (cached) {
        return cached
      }

      return fetch(request)
    })())
  }
})