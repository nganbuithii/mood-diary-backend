import {
  MailSender,
  SendLetterNoticeEmailInput,
  SendSharedLetterArrivedEmailInput,
} from '../../../mail/domain/mail-sender';

export class FakeLetterMailSender implements MailSender {
  public notices: SendLetterNoticeEmailInput[] = [];
  public arrivals: SendSharedLetterArrivedEmailInput[] = [];
  public failing = false;

  sendPasswordResetEmail(): Promise<void> {
    throw new Error('not used in letter tests');
  }

  sendLetterReadyEmail(): Promise<void> {
    throw new Error('not used in letter tests');
  }

  sendDailyReminderEmail(): Promise<void> {
    throw new Error('not used in letter tests');
  }

  sendLetterNoticeEmail(input: SendLetterNoticeEmailInput): Promise<void> {
    if (this.failing) return Promise.reject(new Error('smtp down'));
    this.notices.push(input);
    return Promise.resolve();
  }

  sendSharedLetterArrivedEmail(input: SendSharedLetterArrivedEmailInput): Promise<void> {
    if (this.failing) return Promise.reject(new Error('smtp down'));
    this.arrivals.push(input);
    return Promise.resolve();
  }
}
