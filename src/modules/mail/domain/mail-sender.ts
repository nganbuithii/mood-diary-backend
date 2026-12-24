export interface SendPasswordResetEmailInput {
  to: string;
  resetLink: string;
}

export interface SendLetterReadyEmailInput {
  to: string;
  openLink: string;
  sealedAgo: string;
}

export interface SendDailyReminderEmailInput {
  to: string;
  displayName: string;
  writeLink: string;
  settingsLink: string;
}

interface SharedLetterEmailInput {
  to: string;
  /** null when the sender stayed anonymous. */
  senderName: string | null;
  recipientName: string | null;
  openLink: string;
  stopLink: string;
}

export interface SendLetterNoticeEmailInput extends SharedLetterEmailInput {
  opensIn: string;
}

export interface SendSharedLetterArrivedEmailInput extends SharedLetterEmailInput {
  sealedAgo: string;
}

export interface MailSender {
  sendPasswordResetEmail(input: SendPasswordResetEmailInput): Promise<void>;
  sendLetterReadyEmail(input: SendLetterReadyEmailInput): Promise<void>;
  sendDailyReminderEmail(input: SendDailyReminderEmailInput): Promise<void>;
  sendLetterNoticeEmail(input: SendLetterNoticeEmailInput): Promise<void>;
  sendSharedLetterArrivedEmail(input: SendSharedLetterArrivedEmailInput): Promise<void>;
}

export const MAIL_SENDER = Symbol('MAIL_SENDER');
