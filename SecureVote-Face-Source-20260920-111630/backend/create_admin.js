// create_admin.js
// Creates a SecureVote administrator from temporary environment variables.
// The password is validated, hashed and never printed.

const bcrypt = require('bcrypt');
const { z } = require('zod');

const { db } = require('./db');

const administratorSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(2, 'Administrator name is required.')
      .max(100, 'Administrator name is too long.'),

    email: z
      .string()
      .trim()
      .email('Enter a valid administrator email.')
      .max(254, 'Administrator email is too long.')
      .transform((value) => value.toLowerCase()),

    password: z
      .string()
      .min(12, 'Password must contain at least 12 characters.')
      .max(128, 'Password is too long.')
      .regex(/[a-z]/, 'Password must contain a lowercase letter.')
      .regex(/[A-Z]/, 'Password must contain an uppercase letter.')
      .regex(/[0-9]/, 'Password must contain a number.')
      .regex(
        /[^A-Za-z0-9]/,
        'Password must contain a special character.'
      ),

    role: z.enum([
      'ELECTION_ADMIN',
      'AUDITOR',
    ]),
  })
  .strict();

async function createAdministrator() {
  const input = {
    full_name:
      process.env.SECUREVOTE_ADMIN_NAME || '',
    email:
      process.env.SECUREVOTE_ADMIN_EMAIL || '',
    password:
      process.env.SECUREVOTE_ADMIN_PASSWORD || '',
    role:
      process.env.SECUREVOTE_ADMIN_ROLE ||
      'ELECTION_ADMIN',
  };

  // Remove the plaintext password from the process environment.
  delete process.env.SECUREVOTE_ADMIN_PASSWORD;

  const validation =
    administratorSchema.safeParse(input);

  if (!validation.success) {
    console.error('Administrator was not created.');

    for (const issue of validation.error.issues) {
      console.error(
        `- ${issue.path.join('.')}: ${issue.message}`
      );
    }

    process.exitCode = 1;
    return;
  }

  const {
    full_name,
    email,
    password,
    role,
  } = validation.data;

  const existingAdministrator = db.prepare(`
    SELECT id
    FROM administrators
    WHERE email = ?
  `).get(email);

  if (existingAdministrator) {
    console.error(
      'Administrator was not created: email already exists.'
    );

    process.exitCode = 1;
    return;
  }

  const passwordHash = await bcrypt.hash(
    password,
    12
  );

  const result = db.prepare(`
    INSERT INTO administrators (
      full_name,
      email,
      password_hash,
      role,
      is_active
    )
    VALUES (?, ?, ?, ?, 1)
  `).run(
    full_name,
    email,
    passwordHash,
    role
  );

  console.log({
    administratorCreated: true,
    id: Number(result.lastInsertRowid),
    full_name,
    email,
    role,
    passwordStoredAsBcrypt: true,
  });
}

createAdministrator()
  .catch((err) => {
    console.error(
      'Administrator creation failed:',
      err.message
    );

    process.exitCode = 1;
  })
  .finally(() => {
    db.close();
  });