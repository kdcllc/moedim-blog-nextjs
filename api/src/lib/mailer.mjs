// Message builders and the ACS mailer wrapper. SDK-free: `client` is an EmailClient-shaped object.
import { TOPICS } from '../shared/contract.mjs'

export class MailThrottledError extends Error {
  constructor(cause) {
    super('mail send throttled')
    this.name = 'MailThrottledError'
    this.cause = cause
  }
}

const esc = (v) =>
  String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const base = (from, to) => ({ senderAddress: from, recipients: { to: [{ address: to }] } })

export function contactMessage({ from, to, input }) {
  const topic = TOPICS.find((t) => t.id === input.topic)?.label ?? String(input.topic)
  const plainText = `Name: ${input.name}\nEmail: ${input.email}\nTopic: ${topic}\n\n${input.message}\n`
  const html =
    `<p><strong>Name:</strong> ${esc(input.name)}<br>` +
    `<strong>Email:</strong> ${esc(input.email)}<br>` +
    `<strong>Topic:</strong> ${esc(topic)}</p>` +
    `<p style="white-space:pre-wrap">${esc(input.message)}</p>`
  return {
    ...base(from, to),
    replyTo: [{ address: input.email }],
    content: { subject: `[moedim.dev] ${topic}: ${input.name}`.replace(/[\r\n]+/g, ' '), plainText, html },
  }
}

export function confirmMessage({ from, to, confirmUrl }) {
  return {
    ...base(from, to),
    content: {
      subject: 'Confirm your subscription to moedim.dev',
      plainText: `Please confirm your subscription to new posts on moedim.dev:\n\n${confirmUrl}\n\nIf you did not ask for this, ignore this email and nothing will happen.\n`,
      html:
        `<p>Please confirm your subscription to new posts on moedim.dev.</p>` +
        `<p><a href="${esc(confirmUrl)}">Confirm my subscription</a></p>` +
        `<p>If you did not ask for this, ignore this email and nothing will happen.</p>`,
    },
  }
}

export function newPostMessage({ from, to, post, unsubscribeUrl }) {
  const desc = post.description ?? ''
  return {
    ...base(from, to),
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    content: {
      subject: `New post: ${post.title}`.replace(/[\r\n]+/g, ' '),
      plainText: `${post.title}\n\n${desc}\n\nRead it: ${post.url}\n\nUnsubscribe: ${unsubscribeUrl}\n`,
      html:
        `<h2>${esc(post.title)}</h2><p>${esc(desc)}</p>` +
        `<p><a href="${esc(post.url)}">Read the post</a></p>` +
        `<p style="font-size:12px"><a href="${esc(unsubscribeUrl)}">Unsubscribe</a></p>`,
    },
  }
}

const isThrottle = (e) =>
  e?.statusCode === 429 || /throttl|toomanyrequests|too_many_requests/i.test(String(e?.code ?? ''))

export function createMailer({ client, log }) {
  return {
    async send(message) {
      const controller = new AbortController()
      let accepted = false
      const onResponse = (res) => {
        // The initial POST was accepted (202): stop the SDK before its status poll hits the network.
        if (res?.request?.method === 'POST' && res.status >= 200 && res.status < 300) {
          accepted = true
          controller.abort()
        }
      }
      try {
        await client.beginSend(message, { abortSignal: controller.signal, onResponse })
      } catch (err) {
        if (accepted) return
        if (isThrottle(err)) {
          log?.('mail send throttled')
          throw new MailThrottledError(err)
        }
        throw err
      }
    },
  }
}
