export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

export function getFirebaseErrorMessage(
  error: unknown,
  fallback = 'Firebase request failed.',
): string {
  const message = getErrorMessage(error);
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  const lowerMessage = `${code} ${message}`.toLowerCase();

  if (
    lowerMessage.includes('database') &&
    lowerMessage.includes('does not exist')
  ) {
    return (
      'Firestore database is not created for this Firebase project. ' +
      'Open Firebase Console > Firestore Database > Create database, then try again.'
    );
  }

  if (lowerMessage.includes('aborted') || lowerMessage.includes('too much contention')) {
    return 'Someone else changed this stock or balance. Refresh and try again.';
  }

  if (lowerMessage.includes('app-check') || lowerMessage.includes('app attestation')) {
    return 'This app is not verified for Firebase yet. Update App Check configuration and try again.';
  }

  if (lowerMessage.includes('auth/operation-not-allowed')) {
    return 'Anonymous sign-in is disabled. Enable it in Firebase Authentication before using the pharmacy app.';
  }

  if (
    lowerMessage.includes('permission_denied') ||
    lowerMessage.includes('missing or insufficient permissions') ||
    lowerMessage.includes('permission denied')
  ) {
    return (
      'Firestore permission denied. For this single-user app, update Firebase ' +
      'Firestore Rules to allow reads/writes, or add Firebase Authentication.'
    );
  }

  if (
    lowerMessage.includes('unavailable') ||
    lowerMessage.includes('network') ||
    lowerMessage.includes('offline')
  ) {
    return 'Could not reach Firestore. Check internet connection and try again.';
  }

  return message || fallback;
}
