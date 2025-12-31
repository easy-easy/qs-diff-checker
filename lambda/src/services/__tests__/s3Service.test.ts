import { describe, it, expect, beforeEach } from 'vitest';
import { mockClient, AwsClientStub } from 'aws-sdk-client-mock';
import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { sdkStreamMixin } from '@aws-sdk/util-stream-node';
import { Readable } from 'stream';
import { S3Service } from '../s3Service';

describe('S3Service', () => {
  let s3Mock: AwsClientStub<S3Client>;
  let service: S3Service;
  const bucketName = 'test-bucket';

  beforeEach(() => {
    s3Mock = mockClient(S3Client);
    service = new S3Service(bucketName);
  });

  describe('getAnalysisIds', () => {
    it('should get analysis IDs successfully', async () => {
      const key = 'test-key';
      const mockContent = 'id1\nid2\n\nid3';
      
      const stream = new Readable();
      stream.push(mockContent);
      stream.push(null);

      s3Mock.on(GetObjectCommand).resolves({
        Body: sdkStreamMixin(stream),
      });

      const result = await service.getAnalysisIds(key);

      expect(result).toEqual(['id1', 'id2', 'id3']);
      expect(s3Mock.call(0).args[0].input).toEqual({
        Bucket: bucketName,
        Key: key,
      });
    });

    it('should throw error when body is empty', async () => {
      const key = 'test-key';
      
      s3Mock.on(GetObjectCommand).resolves({
        Body: undefined,
      });

      await expect(service.getAnalysisIds(key)).rejects.toThrow('S3 object body is empty');
    });
  });

  describe('getExistingDefinition', () => {
    it('should get existing definition successfully', async () => {
      const key = 'test-key';
      const mockDefinition = { foo: 'bar' };
      
      const stream = new Readable();
      stream.push(JSON.stringify(mockDefinition));
      stream.push(null);

      s3Mock.on(GetObjectCommand).resolves({
        Body: sdkStreamMixin(stream),
      });

      const result = await service.getExistingDefinition(key);

      expect(result).toEqual(mockDefinition);
    });

    it('should return null when object does not exist (NoSuchKey)', async () => {
      const key = 'test-key';
      const error: any = new Error('NoSuchKey');
      error.name = 'NoSuchKey';
      
      s3Mock.on(GetObjectCommand).rejects(error);

      const result = await service.getExistingDefinition(key);

      expect(result).toBeNull();
    });

    it('should return null when object does not exist (404)', async () => {
      const key = 'test-key';
      const error: any = new Error('NotFound');
      error.$metadata = { httpStatusCode: 404 };
      
      s3Mock.on(GetObjectCommand).rejects(error);

      const result = await service.getExistingDefinition(key);

      expect(result).toBeNull();
    });

    it('should throw error for other errors', async () => {
      const key = 'test-key';
      const error = new Error('S3 error');
      
      s3Mock.on(GetObjectCommand).rejects(error);

      await expect(service.getExistingDefinition(key)).rejects.toThrow('S3 error');
    });
  });

  describe('saveDefinition', () => {
    it('should save definition successfully', async () => {
      const key = 'test-key';
      const definition = { foo: 'bar' };

      s3Mock.on(PutObjectCommand).resolves({});

      await service.saveDefinition(key, definition);

      expect(s3Mock.call(0).args[0].input).toEqual({
        Bucket: bucketName,
        Key: key,
        Body: JSON.stringify(definition, null, 2),
        ContentType: 'application/json',
      });
    });
  });
});
