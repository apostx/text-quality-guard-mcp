# Text Quality Guard MCP

## Problem

AI-generated explanations, analyses and technical documentation are often difficult to understand, even when they are factually correct and grammatically clear.

AI systems frequently assume that readers have subject-specific knowledge they may not have. They may use unfamiliar terms, explain them using other unfamiliar terms, omit essential context, or present information in an unnecessarily abstract or complicated way.

A reader's subject knowledge and language proficiency are independent. An experienced professional may be a complete beginner in an unfamiliar subject.

The goal is to improve the reader's understanding without reducing technical accuracy or losing relevant information.

## Functional requirements

- Support English-language explanations, analyses and technical documentation.
- Allow users to configure subject knowledge from complete beginner to expert.
- Allow users to configure language proficiency independently of subject knowledge.
- Allow users to configure the desired level of detail independently.
- Allow users to specify existing knowledge and account for different knowledge levels across subjects.
- Provide reusable guidance for AI systems generating text for the target audience.
- Validate text independently of the AI system that generated it.
- Identify unexplained terminology, missing prerequisite knowledge, unclear explanations, missing logical connections and unnecessary complexity.
- Identify inappropriate vocabulary, sentence complexity and excessive information density.
- Provide actionable feedback identifying problematic passages and why they are difficult to understand.
- Support improvement of existing text while preserving its meaning, relevant information and technical accuracy.
- Avoid unnecessary explanations and repetition when the reader already has the required knowledge.
- Report uncertainty rather than presenting unreliable validation results as facts.
- Make the functionality accessible through MCP and usable with different AI systems.

## Security and privacy requirements

- Validation must run locally without requiring external services or sending user content outside the local environment.
- Small, locally runnable AI models are acceptable. Large models, dedicated GPUs and paid AI services must not be required.
- Do not collect telemetry or retain submitted text by default.
- Do not expose arbitrary filesystem access or command execution through the validation interface.
- Do not automatically download or update executable components or models.
- Treat submitted text as untrusted data.
- Protect against excessive resource consumption and unintended disclosure of information.
- Keep the implementation and its dependencies auditable.

## Priorities

1. Security and privacy.
2. Reliable validation and genuine comprehensibility for the target reader.
3. Preservation of meaning, technical accuracy and relevant information.
4. Configurability and independence from the text-generating AI.
5. Practical local resource requirements and ease of use.

## Quality requirements

- Validation quality must be demonstrable with reproducible tests covering different audiences and text types.
- Evaluate both missed problems and incorrectly reported problems.
- Document known limitations and the conditions under which results may be unreliable.
