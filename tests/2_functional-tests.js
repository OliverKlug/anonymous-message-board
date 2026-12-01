const chaiHttp = require('chai-http');
const chai = require('chai');
const assert = chai.assert;
const server = require('../server');

chai.use(chaiHttp);

const board = 'functional';
const password = 'delete_me';

function send(method, path, body) {
  return new Promise(function (resolve, reject) {
    const req = chai.request(server)[method](path);
    (body ? req.send(body) : req).end(function (err, res) {
      if (err) reject(err);
      else resolve(res);
    });
  });
}

suite('Functional Tests', function () {
  let keptId;
  let doomedId;
  let replyId;

  test('Creating a new thread: POST request to /api/threads/{board}', function (done) {
    send('post', '/api/threads/' + board, { text: 'kept thread', delete_password: password })
      .then(function () {
        return send('get', '/api/threads/' + board);
      })
      .then(function (res) {
        const thread = res.body[0];
        keptId = thread._id;
        assert.equal(thread.text, 'kept thread');
        assert.isNotNull(thread._id);
        assert.equal(thread.bumped_on, thread.created_on);
        assert.isArray(thread.replies);
        assert.notProperty(thread, 'delete_password');
        assert.notProperty(thread, 'reported');
        done();
      })
      .catch(done);
  });

  test('Viewing the 10 most recent threads with 3 replies each: GET request to /api/threads/{board}', function (done) {
    const creates = [];
    for (let i = 0; i < 10; i++) {
      creates.push(send('post', '/api/threads/' + board, {
        text: 'extra ' + i,
        delete_password: password
      }));
    }
    Promise.all(creates)
      .then(function () {
        return send('get', '/api/threads/' + board);
      })
      .then(function (res) {
        const newest = res.body[0]._id;
        return ['r1', 'r2', 'r3', 'r4'].reduce(function (chain, text) {
          return chain.then(function () {
            return send('post', '/api/replies/' + board, {
              thread_id: newest,
              text: text,
              delete_password: password
            });
          });
        }, Promise.resolve());
      })
      .then(function () {
        return send('get', '/api/threads/' + board);
      })
      .then(function (res) {
        assert.equal(res.body.length, 10);
        assert.equal(res.body[0].replies.length, 3);
        assert.equal(res.body[0].replies[0].text, 'r4');
        assert.notProperty(res.body[0], 'delete_password');
        assert.notProperty(res.body[0].replies[0], 'delete_password');
        done();
      })
      .catch(done);
  });

  test('Deleting a thread with the incorrect password: DELETE request to /api/threads/{board} with an invalid delete_password', function (done) {
    send('post', '/api/threads/' + board, { text: 'doomed', delete_password: password })
      .then(function () {
        return send('get', '/api/threads/' + board);
      })
      .then(function (res) {
        doomedId = res.body.find(function (thread) { return thread.text === 'doomed'; })._id;
        return send('delete', '/api/threads/' + board, { thread_id: doomedId, delete_password: 'wrong' });
      })
      .then(function (res) {
        assert.equal(res.text, 'incorrect password');
        return send('get', '/api/threads/' + board);
      })
      .then(function (res) {
        assert.isOk(res.body.find(function (thread) { return thread._id === doomedId; }));
        done();
      })
      .catch(done);
  });

  test('Deleting a thread with the correct password: DELETE request to /api/threads/{board} with a valid delete_password', function (done) {
    send('delete', '/api/threads/' + board, { thread_id: doomedId, delete_password: password })
      .then(function (res) {
        assert.equal(res.text, 'success');
        return send('get', '/api/threads/' + board);
      })
      .then(function (res) {
        assert.isUndefined(res.body.find(function (thread) { return thread._id === doomedId; }));
        done();
      })
      .catch(done);
  });

  test('Reporting a thread: PUT request to /api/threads/{board}', function (done) {
    send('put', '/api/threads/' + board, { thread_id: keptId })
      .then(function (res) {
        assert.equal(res.text, 'reported');
        done();
      })
      .catch(done);
  });

  test('Creating a new reply: POST request to /api/replies/{board}', function (done) {
    send('post', '/api/replies/' + board, { thread_id: keptId, text: 'a reply', delete_password: password })
      .then(function () {
        return send('get', '/api/replies/' + board + '?thread_id=' + keptId);
      })
      .then(function (res) {
        replyId = res.body.replies[0]._id;
        assert.equal(res.body.replies[0].text, 'a reply');
        assert.equal(res.body.bumped_on, res.body.replies[0].created_on);
        assert.notProperty(res.body.replies[0], 'delete_password');
        done();
      })
      .catch(done);
  });

  test('Viewing a single thread with all replies: GET request to /api/replies/{board}', function (done) {
    send('get', '/api/replies/' + board + '?thread_id=' + keptId)
      .then(function (res) {
        assert.equal(res.body._id, keptId);
        assert.isAtLeast(res.body.replies.length, 1);
        assert.notProperty(res.body, 'reported');
        assert.notProperty(res.body, 'delete_password');
        done();
      })
      .catch(done);
  });

  test('Deleting a reply with the incorrect password: DELETE request to /api/replies/{board} with an invalid delete_password', function (done) {
    send('delete', '/api/replies/' + board, {
      thread_id: keptId,
      reply_id: replyId,
      delete_password: 'wrong'
    })
      .then(function (res) {
        assert.equal(res.text, 'incorrect password');
        return send('get', '/api/replies/' + board + '?thread_id=' + keptId);
      })
      .then(function (res) {
        const reply = res.body.replies.find(function (item) { return item._id === replyId; });
        assert.equal(reply.text, 'a reply');
        done();
      })
      .catch(done);
  });

  test('Deleting a reply with the correct password: DELETE request to /api/replies/{board} with a valid delete_password', function (done) {
    send('delete', '/api/replies/' + board, {
      thread_id: keptId,
      reply_id: replyId,
      delete_password: password
    })
      .then(function (res) {
        assert.equal(res.text, 'success');
        return send('get', '/api/replies/' + board + '?thread_id=' + keptId);
      })
      .then(function (res) {
        const reply = res.body.replies.find(function (item) { return item._id === replyId; });
        assert.equal(reply.text, '[deleted]');
        done();
      })
      .catch(done);
  });

  test('Reporting a reply: PUT request to /api/replies/{board}', function (done) {
    send('put', '/api/replies/' + board, { thread_id: keptId, reply_id: replyId })
      .then(function (res) {
        assert.equal(res.text, 'reported');
        done();
      })
      .catch(done);
  });
});
