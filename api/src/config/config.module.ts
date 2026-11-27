import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { environmentFiles, validateEnvironment } from './environment';

const envFilePath = environmentFiles(process.env.NODE_ENV);

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath,
      ignoreEnvFile: envFilePath.length === 0,
      validate: validateEnvironment,
    }),
  ],
  exports: [ConfigModule],
})
export class ApplicationConfigModule {}
