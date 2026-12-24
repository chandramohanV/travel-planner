// Empties the directory given as the first argument, so every run starts with a new database.
import { rmSync } from 'node:fs';
import { argv } from 'node:process';

const [, , directory] = argv;
if (!directory) throw new Error('Give the directory to empty.');
rmSync(directory, { recursive: true, force: true });
