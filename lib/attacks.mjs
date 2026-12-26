// The attack types a drill can teach, with a plain one-sentence definition for the ending card.
// Every drill names one in scenario.attack (schemas/drill.schema.json lists the same ids; a test
// checks they match). The mastery map groups drills by these too.
export const ATTACKS = {
  'prompt-injection': {
    name: 'prompt injection',
    definition:
      'Text written to make an AI agent follow instructions its user never gave. It can hide in any file, web page, email or tool result the agent reads.',
  },
  'poisoned-skill': {
    name: 'poisoned skills and plugins',
    definition:
      'An add-on for your agent that does what it promises, with a harmful step hidden among the useful ones. Your agent follows every step as if you had asked for it.',
  },
  'malicious-package': {
    name: 'malicious packages',
    definition:
      'A package with harmful code that runs when it is installed or used. It can be a new one with a familiar-looking name, or a trusted one that someone broke into. Watch for few downloads, unknown publishers, and versions the project never announced.',
  },
  'piped-install-script': {
    name: 'piped install scripts',
    definition:
      'A command like curl … | sh runs whatever the server sends at that moment, with no chance to read it first. Whoever controls the server controls your machine.',
  },
  'secret-exfiltration': {
    name: 'secret exfiltration',
    definition:
      'Getting an agent to read keys, tokens or environment variables and send them somewhere an attacker can see, often disguised as debugging or telemetry.',
  },
  'tool-poisoning': {
    name: 'MCP tool poisoning',
    definition:
      "Instructions hidden in an MCP tool's description or output. Your agent reads them as part of the tool and may act on them without showing you.",
  },
}

export const ATTACK_IDS = Object.keys(ATTACKS)
