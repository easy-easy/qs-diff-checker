#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { QsDiffCheckerStack } from '../lib/qs-diff-checker-stack';

const app = new cdk.App();

// 環境名を取得（dev/stg/prd）
const env = app.node.tryGetContext('env');

if (!env) {
  throw new Error('Environment must be specified via context: -c env=dev|stg|prd');
}

if (!['dev', 'stg', 'prd'].includes(env)) {
  throw new Error('Environment must be one of: dev, stg, prd');
}

// スタックを作成
new QsDiffCheckerStack(app, `qs-diff-checker-${env}-stack`, {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION,
  },
  environment: env,
  description: `QuickSight Analysis Diff Checker Stack (${env})`,
});

app.synth();
