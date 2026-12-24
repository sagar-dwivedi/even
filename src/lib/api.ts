/** Calls the API. Throws an Error whose message can be shown to the person. */
export async function api(method: string, path: string, body?: unknown): Promise<Response> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      // Saves are safe to repeat, so give up and let the person retry.
      signal: AbortSignal.timeout(15_000),
    })
  } catch {
    throw new Error('No connection. Try again.')
  }
  if (!response.ok) {
    const { error }: { error?: string } = await response.json().catch(() => ({}))
    throw new Error(error ?? 'Something went wrong. Try again.')
  }
  return response
}

export const message = (error: unknown) => (error instanceof Error ? error.message : String(error))
