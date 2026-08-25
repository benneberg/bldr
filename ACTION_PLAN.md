schema:
  version: 1
  compatible_with:
    - CCC
  generated_by: Repository Bootstrap Prompt
  generated_at: "2026-08-25T03:43:54-07:00"
  repository: bldr

immediate:
  value:
    - title: "Verify delete_file and search_files in chat tool definition"
      description: "Ensure ChatPanel tool schema and server routes for search_files and delete_file stay synchronized."
      priority: HIGH
      expected_benefit: "Guarantees reliable tool invocation across all AI models."
      difficulty: LOW
      evidence:
        - "server.ts lines 800-840"
        - "src/components/chat/ChatPanel.tsx"
      confidence: HIGH
      evidence_state: OBSERVED
      notes: ""

high_priority:
  value:
    - title: "Introduce Automated Unit Testing Framework"
      description: "Add Vitest and write unit tests for WorkspaceMutationService, PluginRuntime, and TelemetryService."
      priority: HIGH
      expected_benefit: "Prevents regressions in filesystem mutation logic and event logging."
      difficulty: MEDIUM
      evidence:
        - "AUDIT.md testing section"
        - "package.json missing test script"
      confidence: HIGH
      evidence_state: INFERRED
      notes: ""
    - title: "Complete Phase 3 Mutation Guarding"
      description: "Refactor any remaining direct fs.writeFile or fs.unlink calls in server.ts to route through WorkspaceMutationService."
      priority: HIGH
      expected_benefit: "Ensures 100% causal SQLite journal coverage for every filesystem change."
      difficulty: MEDIUM
      evidence:
        - "MIGRATION_PLAN.md Phase 3"
      confidence: HIGH
      evidence_state: OBSERVED
      notes: ""

medium_priority:
  value:
    - title: "Implement Phase 5 Replay Engine"
      description: "Build verification utility to reconstruct and validate filesystem state directly from the SQLite mutation journal."
      priority: MEDIUM
      expected_benefit: "Verifiable consistency and crash-recovery for workspaces."
      difficulty: HIGH
      evidence:
        - "todo.md line 71"
        - "MIGRATION_PLAN.md line 21"
      confidence: HIGH
      evidence_state: OBSERVED
      notes: ""
    - title: "Add CI Workflow"
      description: "Create GitHub Actions workflow running npm run lint and npm run build on every push and PR."
      priority: MEDIUM
      expected_benefit: "Automated verification before merging changes."
      difficulty: LOW
      evidence:
        - "AUDIT.md ci_cd section"
      confidence: HIGH
      evidence_state: INFERRED
      notes: ""

low_priority:
  value:
    - title: "Expand Plugin Ecosystem"
      description: "Implement additional specialized plugins (Web Scraper, GitHub, Firebase) under src/services/plugins/."
      priority: LOW
      expected_benefit: "Expands AI tool capability matrix."
      difficulty: MEDIUM
      evidence:
        - "todo.md lines 91-97"
      confidence: HIGH
      evidence_state: OBSERVED
      notes: ""

quick_wins:
  value:
    - title: "Add npm test script placeholder"
      description: "Add 'test' script in package.json calling lint or test runner."
      priority: LOW
      expected_benefit: "Standardizes script interface across build tools."
      difficulty: LOW
      evidence:
        - "package.json scripts"
      confidence: HIGH
      evidence_state: OBSERVED
      notes: ""

long_term:
  value:
    - title: "Multi-tenant Isolation and Remote Deployment Engine"
      description: "Containerize individual workspace sessions for isolated multi-tenant execution."
      priority: LOW
      expected_benefit: "Secure scalability for team-wide cloud hosting."
      difficulty: HIGH
      evidence:
        - "RAILWAY.md"
      confidence: MEDIUM
      evidence_state: INFERRED
      notes: ""
