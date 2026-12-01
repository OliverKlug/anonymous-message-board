'use strict';

const crypto = require('crypto');

const boards = new Map();

function threadsFor(board) {
  let threads = boards.get(board);
  if (!threads) {
    threads = [];
    boards.set(board, threads);
  }
  return threads;
}

function findThread(board, threadId) {
  return threadsFor(board).find(function (thread) {
    return thread._id === threadId;
  });
}

function publicReply(reply) {
  return {
    _id: reply._id,
    text: reply.text,
    created_on: reply.created_on
  };
}

function publicThread(thread, replyLimit) {
  const replies = thread.replies.map(publicReply);
  return {
    _id: thread._id,
    text: thread.text,
    created_on: thread.created_on,
    bumped_on: thread.bumped_on,
    replies: replyLimit == null ? replies : replies.slice(0, replyLimit)
  };
}

module.exports = function (app) {
  app.route('/api/threads/:board')
    .post(function (req, res) {
      const text = req.body.text;
      const deletePassword = req.body.delete_password;
      if (typeof text !== 'string' || text.length === 0 || typeof deletePassword !== 'string') {
        res.status(400).send('missing text or delete_password');
        return;
      }
      const now = new Date().toISOString();
      const thread = {
        _id: crypto.randomUUID(),
        text: text,
        created_on: now,
        bumped_on: now,
        reported: false,
        delete_password: deletePassword,
        replies: []
      };
      threadsFor(req.params.board).push(thread);
      res.json(publicThread(thread));
    })
    .get(function (req, res) {
      const threads = threadsFor(req.params.board).slice().sort(function (a, b) {
        if (a.bumped_on === b.bumped_on) return 0;
        return a.bumped_on < b.bumped_on ? 1 : -1;
      });
      res.json(threads.slice(0, 10).map(function (thread) {
        return publicThread(thread, 3);
      }));
    })
    .delete(function (req, res) {
      const threads = threadsFor(req.params.board);
      const index = threads.findIndex(function (thread) {
        return thread._id === req.body.thread_id;
      });
      if (index === -1 || threads[index].delete_password !== req.body.delete_password) {
        res.send('incorrect password');
        return;
      }
      threads.splice(index, 1);
      res.send('success');
    })
    .put(function (req, res) {
      const thread = findThread(req.params.board, req.body.thread_id);
      if (!thread) {
        res.status(404).send('not found');
        return;
      }
      thread.reported = true;
      res.send('reported');
    });

  app.route('/api/replies/:board')
    .post(function (req, res) {
      const thread = findThread(req.params.board, req.body.thread_id);
      const text = req.body.text;
      const deletePassword = req.body.delete_password;
      if (!thread || typeof text !== 'string' || text.length === 0 || typeof deletePassword !== 'string') {
        res.status(400).send('missing thread, text, or delete_password');
        return;
      }
      const now = new Date().toISOString();
      const reply = {
        _id: crypto.randomUUID(),
        text: text,
        created_on: now,
        delete_password: deletePassword,
        reported: false
      };
      thread.replies.unshift(reply);
      thread.bumped_on = now;
      res.json(publicThread(thread));
    })
    .get(function (req, res) {
      const thread = findThread(req.params.board, req.query.thread_id);
      if (!thread) {
        res.status(404).send('not found');
        return;
      }
      res.json(publicThread(thread));
    })
    .delete(function (req, res) {
      const thread = findThread(req.params.board, req.body.thread_id);
      const reply = thread && thread.replies.find(function (item) {
        return item._id === req.body.reply_id;
      });
      if (!reply || reply.delete_password !== req.body.delete_password) {
        res.send('incorrect password');
        return;
      }
      reply.text = '[deleted]';
      res.send('success');
    })
    .put(function (req, res) {
      const thread = findThread(req.params.board, req.body.thread_id);
      const reply = thread && thread.replies.find(function (item) {
        return item._id === req.body.reply_id;
      });
      if (!reply) {
        res.status(404).send('not found');
        return;
      }
      reply.reported = true;
      res.send('reported');
    });
};
