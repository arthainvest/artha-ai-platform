# Artha AI — Entity Relationship Diagram

```mermaid
erDiagram
    organizations ||--o{ organization_memberships : has
    users ||--o{ organization_memberships : belongs_to

    organizations ||--o{ contacts : owns
    users ||--o{ contacts : assigned_to

    organizations ||--o{ leads : owns
    contacts ||--o{ leads : generates
    users ||--o{ leads : assigned_to
    leads ||--o{ lead_activities : tracks
    users ||--o{ lead_activities : performs

    organizations ||--o{ product_categories : defines
    product_categories ||--o{ financial_products : categorizes
    knowledge_documents ||--o{ financial_products : grounds

    organizations ||--o{ conversations : owns
    contacts ||--o{ conversations : participates
    leads ||--o{ conversations : links_to
    users ||--o{ conversations : assigned_to
    conversations ||--o{ messages : contains

    organizations ||--o{ ai_agents : configures
    ai_agents ||--o{ ai_agent_assignments : assigned_to_channel

    organizations ||--o{ knowledge_documents : stores
    knowledge_documents ||--o{ knowledge_chunks : splits_into

    organizations ||--o{ automation_rules : defines
    automation_rules ||--o{ automation_runs : executes

    organizations ||--o{ follow_up_tasks : tracks
    contacts ||--o{ follow_up_tasks : relates_to
    leads ||--o{ follow_up_tasks : relates_to
    users ||--o{ follow_up_tasks : assigned_to

    organizations ||--o{ consent_records : records
    contacts ||--o{ consent_records : grants_or_withdraws

    organizations ||--o{ audit_logs : logs
    users ||--o{ audit_logs : triggers
```

