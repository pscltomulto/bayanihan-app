export const en = {
  boot: { loading: 'Opening Bayanihan…' },
  common: { back: 'Back', tryAgain: 'Try again' },
  language: { label: 'Language', en: 'English', fil: 'Filipino' },
  welcome: {
    title: 'Neighbors helping neighbors in Dumaguete',
    subtitle: 'Post small tasks, or earn points helping people nearby.',
    continue: 'Continue with phone number',
    offline: 'Signing in needs a connection.',
  },
  phone: {
    title: 'What is your mobile number?',
    label: 'Mobile number',
    prefix: '+63',
    hint: 'We will text you a 6-digit code.',
    privacy: 'We use your number only to sign you in and about your tasks.',
    send: 'Send code',
    sending: 'Sending code…',
    offline: 'Connect to mobile data or Wi-Fi to get your code.',
    invalid: 'Enter a Philippine mobile number, e.g. 09XXXXXXXXX.',
    tooManyLead: 'Too many codes for this number.',
    tooManyRetry: 'You can ask again in <time/>.',
    failedLead: 'We could not send the code.',
    expiredLead: 'You were signed out.',
    expired: 'Sign in again to continue.',
  },
  code: {
    title: 'Enter the code',
    sentTo: 'Sent to {{phone}}.',
    change: 'Change',
    changeLabel: 'Change the number',
    label: 'Code',
  },
  offline: { lead: 'You are offline.' },
  retry: { done: 'You can try again now.' },
  errors: {
    network: 'We could not reach Bayanihan. Check your connection and try again.',
    server: 'Something went wrong on our side. Please try again.',
  },
};

export type Resources = typeof en;
