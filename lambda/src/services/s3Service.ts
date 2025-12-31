import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';

/**
 * S3サービス
 */
export class S3Service {
  private client: S3Client;
  private bucketName: string;

  constructor(bucketName: string) {
    this.client = new S3Client({});
    this.bucketName = bucketName;
  }

  /**
   * S3から分析IDリストを取得
   * @param key S3オブジェクトキー
   * @returns 分析IDの配列
   */
  async getAnalysisIds(key: string): Promise<string[]> {
    try {
      const command = new GetObjectCommand({
        Bucket: this.bucketName,
        Key: key,
      });

      const response = await this.client.send(command);

      if (!response.Body) {
        throw new Error('S3 object body is empty');
      }

      const bodyContent = await response.Body.transformToString();

      // 改行で分割し、空行を除外
      return bodyContent
        .split('\n')
        .map((id) => id.trim())
        .filter((id) => id.length > 0);
    } catch (error) {
      console.error('Error getting analysis IDs from S3:', error);
      throw error;
    }
  }

  /**
   * S3から既存の分析定義を取得
   * @param key S3オブジェクトキー
   * @returns 分析定義のJSON、存在しない場合はnull
   */
  async getExistingDefinition(key: string): Promise<any | null> {
    try {
      const command = new GetObjectCommand({
        Bucket: this.bucketName,
        Key: key,
      });

      const response = await this.client.send(command);

      if (!response.Body) {
        return null;
      }

      const bodyContent = await response.Body.transformToString();
      return JSON.parse(bodyContent);
    } catch (error: any) {
      // NoSuchKeyエラーの場合はnullを返す
      if (error.name === 'NoSuchKey' || error.$metadata?.httpStatusCode === 404) {
        return null;
      }
      console.error('Error getting existing definition from S3:', error);
      throw error;
    }
  }

  /**
   * S3に分析定義を保存
   * @param key S3オブジェクトキー
   * @param definition 分析定義のJSON
   */
  async saveDefinition(key: string, definition: any): Promise<void> {
    try {
      const command = new PutObjectCommand({
        Bucket: this.bucketName,
        Key: key,
        Body: JSON.stringify(definition, null, 2),
        ContentType: 'application/json',
      });

      await this.client.send(command);
      console.log(`Saved definition to S3: ${key}`);
    } catch (error) {
      console.error('Error saving definition to S3:', error);
      throw error;
    }
  }
}
