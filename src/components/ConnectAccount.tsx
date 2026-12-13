import { useAuth } from '../app/providers/authContext';
import { Spinner } from './Spinner';

/** Shown where an account is needed but the person declined or signed out. */
export function ConnectAccount({ message }: { message: string }) {
  const { auth, refresh } = useAuth();
  const connecting = auth.status === 'loading';

  return (
    <div className="connect-account">
      <p>{message}</p>
      {auth.status === 'error' && (
        <p className="form-error" role="alert">
          {auth.message}
        </p>
      )}
      <button
        className="button button--primary"
        type="button"
        onClick={refresh}
        disabled={connecting}
      >
        {connecting ? (
          <>
            <Spinner /> Connecting
          </>
        ) : (
          'Connect Qortal account'
        )}
      </button>
    </div>
  );
}
