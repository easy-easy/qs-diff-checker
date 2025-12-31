import { Handler } from 'aws-lambda';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { QuickSightClient, DescribeAnalysisDefinitionCommand } from '@aws-sdk/client-quicksight';

/**
 * Lambda関数のイベントパラメータ
 */
interface SaveDefinitionsEvent {
  analysisIds: string[];
}

/**
 * 保存結果
 */
interface SaveResult {
  analysisId: string;
  success: boolean;
  error?: string;
}

/**
 * 環境変数
 */
interface EnvironmentVariables {
  BUCKET_NAME: string;
  AWS_ACCOUNT_ID: string;
  DEFINITIONS_PREFIX: string;
}

/**
 * 環境変数を取得
 */
function getEnvironmentVariables(): EnvironmentVariables {
  const bucketName = process.env.BUCKET_NAME;
  const awsAccountId = process.env.AWS_ACCOUNT_ID;
  const definitionsPrefix = process.env.DEFINITIONS_PREFIX || 'definitions/';

  if (!bucketName || !awsAccountId) {
    throw new Error('Required environment variables are not set');
  }

  return {
    BUCKET_NAME: bucketName,
    AWS_ACCOUNT_ID: awsAccountId,
    DEFINITIONS_PREFIX: definitionsPrefix,
  };
}

/**
 * QuickSightから分析定義を取得
 */
async function getAnalysisDefinition(
  client: QuickSightClient,
  awsAccountId: string,
  analysisId: string,
): Promise<any> {
  const command = new DescribeAnalysisDefinitionCommand({
    AwsAccountId: awsAccountId,
    AnalysisId: analysisId,
  });

  const response = await client.send(command);
  return response.Definition;
}

/**
 * S3に分析定義を保存
 */
async function saveDefinitionToS3(
  client: S3Client,
  bucketName: string,
  key: string,
  definition: any,
): Promise<void> {
  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: key,
    Body: JSON.stringify(definition, null, 2),
    ContentType: 'application/json',
  });

  await client.send(command);
}

/**
 * 単一の分析定義を保存
 */
async function saveAnalysisDefinition(
  s3Client: S3Client,
  quicksightClient: QuickSightClient,
  env: EnvironmentVariables,
  analysisId: string,
): Promise<SaveResult> {
  try {
    console.log(`Processing analysis: ${analysisId}`);

    // QuickSightから定義を取得
    const definition = await getAnalysisDefinition(quicksightClient, env.AWS_ACCOUNT_ID, analysisId);

    // S3に保存（上書き）
    const key = `${env.DEFINITIONS_PREFIX}${analysisId}.json`;
    await saveDefinitionToS3(s3Client, env.BUCKET_NAME, key, definition);

    console.log(`Successfully saved definition for ${analysisId} to s3://${env.BUCKET_NAME}/${key}`);

    return {
      analysisId,
      success: true,
    };
  } catch (error: any) {
    console.error(`Error saving definition for ${analysisId}:`, error);
    return {
      analysisId,
      success: false,
      error: error.message || 'Unknown error',
    };
  }
}

/**
 * Lambda handler
 */
export const handler: Handler = async (event: SaveDefinitionsEvent, _context) => {
  console.log('Starting QuickSight analysis definitions save');
  console.log('Event:', JSON.stringify(event, null, 2));

  try {
    // イベントパラメータの検証
    if (!event.analysisIds || !Array.isArray(event.analysisIds)) {
      throw new Error('Invalid event: analysisIds must be an array');
    }

    if (event.analysisIds.length === 0) {
      console.log('No analysis IDs provided');
      return {
        statusCode: 200,
        body: JSON.stringify({ message: 'No analysis IDs to process' }),
      };
    }

    // 環境変数を取得
    const env = getEnvironmentVariables();

    // クライアントを初期化
    const s3Client = new S3Client({});
    const quicksightClient = new QuickSightClient({});

    console.log(`Processing ${event.analysisIds.length} analysis IDs`);

    // 各分析定義を保存
    const results: SaveResult[] = [];
    for (const analysisId of event.analysisIds) {
      const result = await saveAnalysisDefinition(s3Client, quicksightClient, env, analysisId);
      results.push(result);
    }

    // 結果を集計
    const successCount = results.filter((r) => r.success).length;
    const failureCount = results.filter((r) => !r.success).length;

    console.log(`Save completed: ${successCount} succeeded, ${failureCount} failed`);

    return {
      statusCode: 200,
      body: JSON.stringify({
        message: 'Save definitions completed',
        summary: {
          total: event.analysisIds.length,
          succeeded: successCount,
          failed: failureCount,
        },
        results: results,
      }),
    };
  } catch (error: any) {
    console.error('Error in Lambda handler:', error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        message: 'Error during save definitions',
        error: error.message,
      }),
    };
  }
};
