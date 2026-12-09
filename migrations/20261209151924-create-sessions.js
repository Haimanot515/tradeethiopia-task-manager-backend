module.exports = {
  async up(db) {
    await db.createCollection('sessions');
    await db.collection('sessions').createIndex({ userId: 1, revokedAt: 1 });
    await db.collection('sessions').createIndex({ refreshTokenHash: 1 });
    await db.collection('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    await db.collection('users').updateMany({}, { $unset: { tokenVersion: '' } });
  },

  async down(db) {
    await db.collection('sessions').drop();
  },
};
