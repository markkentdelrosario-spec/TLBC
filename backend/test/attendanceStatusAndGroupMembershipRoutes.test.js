const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const express = require('express');
const mongoose = require('mongoose');

let authenticatedUser;
const emittedEvents = [];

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
  authorizeSecondaryDesignation(req, res, next) {
    next();
  },
  authorizeSmallGroupLeader(req, res, next) {
    next();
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

const middlewareId = require.resolve('../middleware/authMiddleware');
const realtimeId = require.resolve('../realtime/realtime');
const notificationsId = require.resolve('../services/notifications');
const attendanceRoutes = requireWithMocks('../routes/attendanceRoutes', {
  [middlewareId]: authMiddlewareMock,
  [realtimeId]: {
    emitToAll: (event, payload) => emittedEvents.push({ event, payload }),
  },
  [notificationsId]: { createNotification: async () => {} },
});
const groupRoutes = requireWithMocks('../routes/groupRoutes', {
  [middlewareId]: authMiddlewareMock,
});

const AttendanceLog = require('../models/AttendanceLog');
const Beneficiary = require('../models/Beneficiary');
const LifeCoachGroup = require('../models/LifeCoachGroup');
const User = require('../models/User');

function stub(t, target, key, value) {
  const original = target[key];
  target[key] = value;
  t.after(() => {
    target[key] = original;
  });
}

function queryResult(value) {
  return {
    sort() {
      return this;
    },
    select() {
      return this;
    },
    lean: async () => value,
  };
}

test('attendance status changes persist and broadcast only after a successful save; group members can be added by email', async (t) => {
  emittedEvents.length = 0;
  const actorId = new mongoose.Types.ObjectId();
  const targetId = new mongoose.Types.ObjectId();
  const groupId = new mongoose.Types.ObjectId();
  const beneficiaryId = new mongoose.Types.ObjectId();
  const group = { _id: groupId, name: 'Group 1', groupNumber: 1 };
  const targetUser = {
    _id: targetId,
    displayName: 'Test Member',
    secondaryDesignations: [],
  };
  const beneficiary = { _id: beneficiaryId, group: groupId };
  let persistedStatus = 'absent';
  let failAttendanceSave = false;
  let createdMembership;
  let queriedEmail;

  authenticatedUser = { _id: actorId, role: 'admin' };
  const attendanceLog = {
    _id: new mongoose.Types.ObjectId(),
    isNew: false,
    status: 'absent',
    save: async function save() {
      if (failAttendanceSave) throw new Error('simulated attendance save failure');
      persistedStatus = this.status;
      return this;
    },
  };

  stub(t, LifeCoachGroup, 'findOne', () => queryResult(group));
  stub(t, User, 'findOne', (filter) => {
    if (filter.email) queriedEmail = filter.email;
    return { select: async () => targetUser };
  });
  stub(t, Beneficiary, 'findOne', (filter) => (
    filter.group
      ? { select: async () => beneficiary }
      : Promise.resolve(null)
  ));
  stub(t, Beneficiary, 'create', async (membership) => {
    createdMembership = membership;
    return { _id: beneficiaryId, ...membership };
  });
  stub(t, AttendanceLog, 'findOne', async () => attendanceLog);

  const app = express();
  app.use(express.json());
  app.use('/api/attendance', attendanceRoutes);
  app.use('/api/groups', groupRoutes);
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

  const updateResponse = await fetch(`${baseUrl}/attendance/status/${targetId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'present', groupId: String(groupId) }),
  });
  assert.equal(updateResponse.status, 200);
  assert.equal(persistedStatus, 'present');
  assert.equal(emittedEvents.length, 1);
  assert.equal(emittedEvents[0].event, 'attendance:recorded');
  assert.equal(emittedEvents[0].payload.userId, String(targetId));
  assert.equal(emittedEvents[0].payload.groupId, String(groupId));
  assert.equal(emittedEvents[0].payload.status, 'present');

  failAttendanceSave = true;
  const eventCountBeforeFailure = emittedEvents.length;
  const failedUpdateResponse = await fetch(`${baseUrl}/attendance/status/${targetId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'late', groupId: String(groupId) }),
  });
  assert.equal(failedUpdateResponse.status, 500);
  assert.equal(emittedEvents.length, eventCountBeforeFailure);

  authenticatedUser = {
    _id: actorId,
    role: 'member',
    secondaryDesignations: ['Small Group Leader'],
  };
  const addMemberResponse = await fetch(`${baseUrl}/groups/members`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: '  MEMBER@example.com  ' }),
  });
  const addMemberResult = await addMemberResponse.json();
  assert.equal(addMemberResponse.status, 201);
  assert.equal(addMemberResult.member.name, 'Test Member');
  assert.equal(queriedEmail, 'member@example.com');
  assert.equal(createdMembership.user, targetId);
  assert.equal(createdMembership.group, groupId);
});
