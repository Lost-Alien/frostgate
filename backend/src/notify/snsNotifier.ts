import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";

export interface AlertResult {
  published: boolean;
  messageId: string | null;
  topicArn: string | null;
  error?: string;
}

export class SnsNotifier {
  private readonly client: SNSClient | null;
  public readonly topicArn: string | null;

  constructor(topicArn: string | undefined, region: string) {
    this.topicArn = topicArn && topicArn.trim().length > 0 ? topicArn.trim() : null;
    this.client = this.topicArn ? new SNSClient({ region }) : null;
  }

  async publishEscalation(subject: string, message: string, metadata: Record<string, string | number | boolean>): Promise<AlertResult> {
    if (!this.client || !this.topicArn) {
      return { published: false, messageId: null, topicArn: null };
    }
    try {
      const resp = await this.client.send(
        new PublishCommand({
          TopicArn: this.topicArn,
          Subject: subject.slice(0, 100),
          Message: `${message}\n\n---\nStructured Metadata:\n${JSON.stringify(metadata, null, 2)}`,
        })
      );
      return {
        published: true,
        messageId: resp.MessageId ?? null,
        topicArn: this.topicArn,
      };
    } catch (err) {
      return {
        published: false,
        messageId: null,
        topicArn: this.topicArn,
        error: err instanceof Error ? err.message : "SNS publish failed",
      };
    }
  }
}
