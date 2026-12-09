import { DataSource } from 'typeorm';

export interface DbConnectionConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
}

export function createDataSource(config: DbConnectionConfig): DataSource {
  return new DataSource({
    type: 'postgres',
    host: config.host,
    port: config.port,
    username: config.username,
    password: config.password,
    database: config.database,
    synchronize: false,
    logging: false,
  });
}

export function controlDbConfigFromEnv(): DbConnectionConfig {
  return {
    host: process.env.CONTROL_DB_HOST ?? 'localhost',
    port: Number(process.env.CONTROL_DB_PORT ?? 5435),
    username: process.env.CONTROL_DB_USER ?? 'plentywise',
    password: process.env.CONTROL_DB_PASSWORD ?? 'plentywise_dev_password',
    database: process.env.CONTROL_DB_NAME ?? 'pw_landlord',
  };
}
