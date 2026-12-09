/**
 * Outside-channel dispatch contract (same idea as the Ehte project).
 *
 * NotificationService never talks to an email vendor directly. Each channel is a
 * small provider implementing this interface and registered under
 * NOTIFICATION_CHANNEL_PROVIDERS. A channel without a provider is simply skipped.
 *
 * send() must THROW on failure: the service retries with backoff and marks the
 * delivery FAILED after the last attempt.
 */
export const NOTIFICATION_CHANNEL_PROVIDERS = Symbol('NOTIFICATION_CHANNEL_PROVIDERS');

export type NotificationOutboundChannel = 'EMAIL';

export interface NotificationChannelMessage {
  notificationId: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  to: { email: string; name: string };
}

export interface NotificationChannelProvider {
  readonly channel: NotificationOutboundChannel;
  send(message: NotificationChannelMessage): Promise<void>;
}
