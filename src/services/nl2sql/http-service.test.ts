import { describe, expect, it, vi } from 'vitest'
import { createHttpNl2SqlService } from './http-service'

describe('database management HTTP contract', () => {
  it('uploads database files as multipart without overriding the boundary header', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({
      jobId: 'import-job-1',
      status: 'uploaded',
    }))
    const service = createHttpNl2SqlService({
      baseUrl: 'https://backend.example',
      endpoints: { importDatabase: '/api/databases/import' },
      fetchImplementation: fetcher,
    })
    const file = new File(['fixture'], 'fixture.sql', { type: 'application/sql' })

    await service.importDatabase({
      file,
      dialect: 'PostgreSQL',
      displayName: 'Fixture database',
    })

    expect(fetcher).toHaveBeenCalledOnce()
    const [url, request] = fetcher.mock.calls[0]!
    expect(url).toBe('https://backend.example/api/databases/import')
    expect(request?.method).toBe('POST')
    expect(request?.headers).toEqual({ Accept: 'application/json' })
    const body = request?.body as FormData
    expect(body.get('file')).toBe(file)
    expect(body.get('dialect')).toBe('PostgreSQL')
    expect(body.get('displayName')).toBe('Fixture database')
  })

  it('encodes dynamic job and database path parameters', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({
        jobId: 'job/with space',
        status: 'introspecting',
        progress: 50,
      }))
      .mockResolvedValueOnce(new Response(undefined, { status: 204 }))
    const service = createHttpNl2SqlService({
      baseUrl: 'https://backend.example/',
      endpoints: {
        getImportJob: '/api/databases/import/jobs/{jobId}',
        removeDatabase: '/api/databases/{databaseId}',
      },
      fetchImplementation: fetcher,
    })

    await service.getImportJob({ jobId: 'job/with space' })
    await service.removeDatabase({ databaseId: 'database/with space' })

    expect(fetcher.mock.calls[0]?.[0]).toBe(
      'https://backend.example/api/databases/import/jobs/job%2Fwith%20space',
    )
    expect(fetcher.mock.calls[0]?.[1]?.method).toBe('GET')
    expect(fetcher.mock.calls[1]?.[0]).toBe(
      'https://backend.example/api/databases/database%2Fwith%20space',
    )
    expect(fetcher.mock.calls[1]?.[1]?.method).toBe('DELETE')
  })

  it('rejects ready jobs that do not include a registered database', async () => {
    const service = createHttpNl2SqlService({
      endpoints: { getConnectionJob: '/connection-jobs/{jobId}' },
      fetchImplementation: vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({
        jobId: 'connection-job-1',
        status: 'ready',
      })),
    })

    await expect(service.getConnectionJob({ jobId: 'connection-job-1' })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    })
  })
})

function jsonResponse(value: unknown) {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}
