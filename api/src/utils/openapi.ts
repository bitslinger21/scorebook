/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import yaml from 'yaml';
import fs from 'fs';
import { INestApplication, Logger } from '@nestjs/common';
import { version } from '../../package.json';

const YAML_SPEC_PATH = './generated/openapi.yaml';
const JSON_SPEC_PATH = './generated/client/typescript-axios/openapi.json';
const logger: Logger = new Logger('OpenAPI');

export function generateSpec(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('Baseball Realtime API')
    .setDescription('API for baseball-realtime')
    .setVersion(version)
    .build();

  logger.log('Generating OpenAPI spec');
  const doc = SwaggerModule.createDocument(app, config, {
    operationIdFactory(controllerKey: string, methodKey: string) {
      // Remove 'Controller' from the generated operation id.
      // The result is something like `Resource_method` and works well for client sdk generation.
      return `${controllerKey.replace('Controller', '')}_${methodKey}`;
    },
  });
  nameEnumMembers(doc);
  return doc;
}

// The client generator names enum members from their values and drops
// symbols, so a level enum's 'A+' and 'A' both became `A` (a duplicate key
// the client can't compile: Level in 1.0.55, MinorLevel in 1.0.61). Every
// enum that holds level values gets these names; the wire values are
// unchanged. Any other enum whose generated names would collide fails
// spec generation instead of shipping a broken client.
const LEVEL_VARNAMES: Readonly<Record<string, string>> = {
  MLB: 'Mlb',
  AAA: 'Aaa',
  AA: 'Aa',
  'A+': 'APlus',
  A: 'A',
  ROK: 'Rok',
};

/** Roughly how the typescript-axios generator names an enum member. */
function generatedName(v: string): string {
  const words = v.split(/[^A-Za-z0-9]+/).filter((w) => w !== '');
  const name = words
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join('');
  return /^[0-9]/.test(name) ? `_${name}` : name;
}

function nameEnumMembers(doc: OpenAPIObject): void {
  const schemas = doc.components?.schemas ?? {};
  for (const [name, raw] of Object.entries(schemas)) {
    const schema = raw as { enum?: unknown[]; 'x-enum-varnames'?: string[] };
    if (!Array.isArray(schema.enum)) continue;
    const values = schema.enum.map(String);
    if (values.includes('A+')) {
      schema['x-enum-varnames'] = values.map(
        (v) => LEVEL_VARNAMES[v] ?? generatedName(v),
      );
    }
    const names = schema['x-enum-varnames'] ?? values.map(generatedName);
    const dup = names.find((n, i) => names.indexOf(n) !== i);
    if (dup != null) {
      throw new Error(
        `Enum ${name}: two values would both be named "${dup}" in the generated client; add x-enum-varnames`,
      );
    }
  }
}

function readExistingSpec(): string {
  logger.log(`Loading OpenAPI spec at ${YAML_SPEC_PATH}`);
  return fs.readFileSync(YAML_SPEC_PATH, 'utf-8');
}

export function specMatchesExisting(spec: OpenAPIObject): boolean {
  const existingSpecString = readExistingSpec();
  const newSpecString = yaml.stringify(spec);
  return existingSpecString === newSpecString;
}

export function saveSpec(spec: OpenAPIObject) {
  logger.log(`Saving OpenAPI spec to ${YAML_SPEC_PATH}`);
  fs.writeFileSync(YAML_SPEC_PATH, yaml.stringify(spec));

  logger.log(`Saving OpenAPI spec to ${JSON_SPEC_PATH}`);
  fs.writeFileSync(JSON_SPEC_PATH, JSON.stringify(spec, null, 2));
}

export function serveSpec(
  app: INestApplication,
  path: string,
  spec: OpenAPIObject,
) {
  SwaggerModule.setup(path, app, spec);
}
