/**
 * 型定義
 */

/**
 * 差分チェック結果
 */
export interface DiffResult {
  analysisId: string;
  hasChange: boolean;
  isNew: boolean;
  error?: string;
}

/**
 * 通知メッセージの内容
 */
export interface NotificationMessage {
  changedAnalyses: string[];
  newAnalyses: string[];
  unchangedAnalyses: string[];
  errors: Array<{ analysisId: string; error: string }>;
}

/**
 * 環境変数
 */
export interface EnvironmentVariables {
  BUCKET_NAME: string;
  SNS_TOPIC_ARN: string;
  AWS_ACCOUNT_ID: string;
  INPUT_PREFIX: string;
  DEFINITIONS_PREFIX: string;
}
