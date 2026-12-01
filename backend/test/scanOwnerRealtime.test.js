const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const express = require('express');
const mongoose = require('mongoose');

let authenticatedUser;
let attendanceSaved = false;
let customEventScanSaved = false;
let existingAttendance = null;
let duplicateCustomEventScan = false;
let unknownQr = false;
const ownerEvents = [];
const broadcasts = [];

const authMiddlewareMock = {
  authenticate(req, res, next) {
    req.user = authenticatedUser;
    next();
  },
  authorizeLifeCoach(req, res, next) {
    next();
  },
  authorizeAttendanceStatusManagement(req, res, next) {
    next();
  },
};

const realtimeMock = {
  emitToAll(event, payload) {
    broadcasts.push({ event, payload });
  },
  emitToUser(userId, event, payload) {
    ownerEvents.push({
      recipient: String(userId),
      event,
      payload,
      persisted: attendanceSaved || customEventScanSaved,
    });
  },
};

function requireWithMocks(request, mockedModules) {
  const overrides = Object.entries(mockedModules).map(([id, exports]) => {
    const previous = require.cache[id];
    const mockModule = new Module(id);
    mockModule.filename = id;
    mockModule.loaded = true;
    mockModule.exports = exports;
    require.cache[id] = mockModule;
    return { id, previous };
  });
  const routeId = require.resolve(request);
  delete require.cache[routeId];
  try {
    return require(routeId);
  } finally {
    for (const { id, previous } of overrides) {
      if (previous) require.cache[id] = previous;
      else delete require.cache[id];
    }
  }
}

function stub(t, target, key, value) {
  const original = target[key];
  target[key] = value;
  t.after(() => {
    target[key] = original;
  });
}

function queryResult(value) {
  return {
    select() {
      return this;
    },
    lean: async () => value,
  };
}

function populatedQuery(value) {
  return {
    populate() {
      return this;
    },
    select: async () => value,
    then(resolve, reject) {
      return Promise.resolve(value).then(resolve, reject);
    },
  };
}

const middlewareId = require.resolve('../middleware/authMiddleware');
const realtimeId = require.resolve('../realtime/realtime');
const notificationsId = require.resolve('../services/notifications');
const attendanceDateId = require.resolve('../utils/attendanceDate');
const attendanceRoutes = requireWithMocks('../routes/attendanceRoutes', {
  [middlewareId]: authMiddlewareMock,
  [realtimeId]: realtimeMock,
  [notificationsId]: { createNotification: async () => {} },
  [attendanceDateId]: {
    getChurchAttendanceDate: () => new Date('2026-11-29T00:00:00.000Z'),
    getAttendanceStatus: () => 'present',
    getChurchAttendanceSundayDate: () => new Date('2026-11-29T00:00:00.000Z'),
    isChurchAttendanceSunday: () => true,
    hasAttendanceCutoffPassed: () => false,
  },
});
const customEventRoutes = requireWithMocks('../routes/customEventRoutes', {
  [middlewareId]: authMiddlewareMock,
  [realtimeId]: realtimeMock,
});

const AttendanceLog = require('../models/AttendanceLog');
const Beneficiary = require('../models/Beneficiary');
const CustomEvent = require('../models/CustomEvent');
const CustomEventAttendanceScan = require('../models/CustomEventAttendanceScan');
const User = require('../models/User');

test('successful Sunday and special-event QR scans send private confirmations to the QR owner', async (t) => {
  ownerEvents.length = 0;
  broadcasts.length = 0;
  attendanceSaved = false;
  customEventScanSaved = false;
  existingAttendance = null;
  duplicateCustomEventScan = false;
  unknownQr = false;

  const scannerId = new mongoose.Types.ObjectId();
  const ownerId = new mongoose.Types.ObjectId();
  const beneficiaryId = new mongoose.Types.ObjectId();
  const groupId = new mongoose.Types.ObjectId();
  const eventId = new mongoose.Types.ObjectId();
  const owner = {
    _id: ownerId,
    displayName: 'QR Owner',
    isActive: true,
    role: 'member',
  };
  const beneficiary = {
    _id: beneficiaryId,
    user: owner,
    group: { _id: groupId, isActive: true, name: 'Group 1' },
  };
  const eventBeneficiary = { _id: beneficiaryId, user: ownerId };
  const event = { _id: eventId, name: 'Community Gathering' };
  authenticatedUser = { _id: scannerId, role: 'member' };

  stub(t, Beneficiary, 'findOne', (filter) => (
    filter.qrCodeId
      ? unknownQr
        ? populatedQuery(null)
        : {
          ...populatedQuery(beneficiary),
          select: async () => eventBeneficiary,
        }
      : Promise.resolve(null)
  ));
  stub(t, User, 'findOne', () => ({
    select: async () => owner,
  }));
  stub(t, AttendanceLog, 'findOne', async () => existingAttendance);
  stub(t, AttendanceLog.prototype, 'save', async function saveAttendance() {
    attendanceSaved = true;
    return this;
  });
  stub(t, CustomEvent, 'findOne', () => queryResult(event));
  stub(t, CustomEventAttendanceScan, 'create', async (scan) => {
    if (duplicateCustomEventScan) {
      const error = new Error('Duplicate custom event scan.');
      error.code = 11000;
      throw error;
    }
    customEventScanSaved = true;
    return { ...scan, scannedAt: new Date('2026-11-29T01:00:00.000Z') };
  });

  const app = express();
  app.use(express.json());
  app.use('/api/attendance', attendanceRoutes);
  app.use('/api/custom-events', customEventRoutes);
  app.use((error, req, res, next) => {
    res.status(500).json({ message: error.message });
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve, reject) => {
    server.closeAllConnections();
    server.close((error) => (error ? reject(error) : resolve()));
  }));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  const sundayResponse = await fetch(`${baseUrl}/attendance/check-in`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ qrToken: 'member-qr-code' }),
  });
  assert.equal(sundayResponse.status, 201);
  assert.equal(ownerEvents.length, 1);
  assert.equal(ownerEvents[0].recipient, String(ownerId));
  assert.equal(ownerEvents[0].event, 'attendance:check-in-confirmed');
  assert.match(ownerEvents[0].payload.message, /Sunday service attendance/);
  assert.equal(ownerEvents[0].persisted, true);

  attendanceSaved = false;
  const specialEventResponse = await fetch(
    `${baseUrl}/custom-events/${eventId}/scans`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qrToken: 'member-qr-code' }),
    }
  );
  assert.equal(specialEventResponse.status, 201);
  assert.equal(ownerEvents.length, 2);
  assert.equal(ownerEvents[1].recipient, String(ownerId));
  assert.equal(ownerEvents[1].event, 'attendance:check-in-confirmed');
  assert.match(ownerEvents[1].payload.message, /Community Gathering/);
  assert.equal(ownerEvents[1].persisted, true);

  existingAttendance = { method: 'qr' };
  const duplicateSundayResponse = await fetch(`${baseUrl}/attendance/check-in`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ qrToken: 'member-qr-code' }),
  });
  assert.equal(duplicateSundayResponse.status, 409);

  existingAttendance = null;
  unknownQr = true;
  const failedSundayResponse = await fetch(`${baseUrl}/attendance/check-in`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ qrToken: 'unknown-qr-code' }),
  });
  assert.equal(failedSundayResponse.status, 404);
  unknownQr = false;

  duplicateCustomEventScan = true;
  const duplicateEventResponse = await fetch(
    `${baseUrl}/custom-events/${eventId}/scans`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qrToken: 'member-qr-code' }),
    }
  );
  assert.equal(duplicateEventResponse.status, 409);
  assert.equal(ownerEvents.length, 2);
});
