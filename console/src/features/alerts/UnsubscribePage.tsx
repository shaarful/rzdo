import { useMutation } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router'

import { unsubscribe } from './api.ts'

const NAMES: Record<string, string> = { digest: 'the Daily Digest', newsletter: 'the newsletter', all: 'all emails' }

/** The link at the bottom of every alert email. Works without signing in. */
export function UnsubscribePage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const list = params.get('list') ?? 'all'
  const action = useMutation({ mutationFn: () => unsubscribe(token, list) })

  return (
    <section className="narrow">
      <h1>Unsubscribe</h1>
      {action.isSuccess ? (
        <>
          <p>
            {action.data.email} will no longer receive {NAMES[list] ?? 'these emails'}.
          </p>
          <p>
            <Link to="/account">Change your preferences</Link> at any time.
          </p>
        </>
      ) : (
        <>
          <p>Stop receiving {NAMES[list] ?? 'these emails'} from RZDO-EWS?</p>
          <button type="button" className="button" disabled={!token || action.isPending} onClick={() => action.mutate()}>
            Unsubscribe
          </button>
          {action.error && <p className="error">{action.error.message}</p>}
        </>
      )}
    </section>
  )
}
