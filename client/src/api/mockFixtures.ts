import {
  ApplicationDocument,
  ApplicationEvent,
  ApplicationSummary,
  AuditLogEntry,
  ChatMessage,
  CustomerMessage,
  ManagerApplicationRow,
  ManagerDashboardStats,
  NotificationItem,
  Policy,
  PublicConfig,
  SummaryReport,
  TrackingData,
  User,
  Workflow,
} from '../types/spec';

export const SEED_USERS: (User & { password: string })[] = [
  {
    id: '665f00000000000000000001',
    name: 'Asha Patel',
    email: 'customer1@demo.com',
    password: 'Password123!',
    role: 'customer',
    phone: '07700900111',
    isActive: true,
    createdAt: '2026-11-20T09:00:00.000Z',
  },
  {
    id: '665f00000000000000000002',
    name: 'Liam Brooks',
    email: 'customer2@demo.com',
    password: 'Password123!',
    role: 'customer',
    phone: '07700900222',
    isActive: true,
    createdAt: '2026-11-22T10:30:00.000Z',
  },
  {
    id: '665f00000000000000000003',
    name: 'Alex Rivera',
    email: 'manager@demo.com',
    password: 'Password123!',
    role: 'manager',
    phone: '07700900333',
    isActive: true,
    createdAt: '2026-11-01T08:00:00.000Z',
  },
  {
    id: '665f00000000000000000004',
    name: 'Elena Vance',
    email: 'admin@demo.com',
    password: 'Password123!',
    role: 'admin',
    phone: '07700900444',
    isActive: true,
    createdAt: '2026-11-01T08:00:00.000Z',
  },
];

export const SEED_PUBLIC_CONFIG: PublicConfig = {
  supportEmail: 'support@example.com',
  supportPhone: '000-000-0000',
  supportHours: 'Mon-Fri 9:00-18:00',
  maxUploadMb: 5,
};

export const SEED_WORKFLOWS: Workflow[] = [
  {
    id: '665e20000000000000000001',
    name: 'Broadband onboarding',
    category: 'onboarding',
    policyId: '665e10000000000000000001',
    policyVersion: 1,
    version: 1,
    status: 'published',
    publishedAt: '2026-11-15T12:00:00.000Z',
    publishedBy: '665f00000000000000000004',
    generationMeta: {
      confidence: 0.88,
      warnings: [],
      generatedAt: '2026-11-15T11:40:00.000Z',
      model: 'claude-sonnet-5-5',
    },
    stages: [
      {
        key: 'application_received',
        order: 1,
        name: 'Application received',
        customerDescription: 'We have your application and are getting it ready for review.',
        ownerType: 'system',
        slaHours: 24,
        isTerminal: false,
        requiredDocuments: [],
        commonBlockers: [],
        customerNextAction: null,
        exitCriteria: 'Initial order validation complete.',
        sourceRefs: [
          {
            policyId: '665e10000000000000000001',
            policyVersion: 1,
            chunkId: 'pol665e-v1-c003',
            title: 'Onboarding Policy',
            page: 1,
            section: 'Application intake',
            snippet: 'New broadband applications are logged and queued for verification within 24 hours.',
          },
        ],
      },
      {
        key: 'identity_review',
        order: 2,
        name: 'Identity review',
        customerDescription: 'We check your ID and address match your application.',
        ownerType: 'provider',
        slaHours: 48,
        isTerminal: false,
        requiredDocuments: [
          {
            key: 'proof_of_address',
            label: 'Proof of address',
            description: 'A utility bill or bank statement from the last 3 months.',
          },
        ],
        commonBlockers: [
          {
            code: 'ID_UNREADABLE',
            label: 'ID image unreadable',
            customerMessage:
              'The ID photo we received is too blurry to read. Please upload a clearer one.',
            typicalResolutionHours: 24,
          },
        ],
        customerNextAction: 'Upload a proof of address if you have not already.',
        exitCriteria: 'Identity and address verified.',
        sourceRefs: [
          {
            policyId: '665e10000000000000000001',
            policyVersion: 1,
            chunkId: 'pol665e-v1-c014',
            title: 'Onboarding Policy',
            page: 3,
            section: 'Identity verification',
            snippet: 'Applicants must provide proof of address dated within 3 months.',
          },
        ],
      },
      {
        key: 'approved',
        order: 3,
        name: 'Approved',
        customerDescription: 'Your application is approved and scheduled for provisioning.',
        ownerType: 'provider',
        slaHours: 24,
        isTerminal: false,
        requiredDocuments: [],
        commonBlockers: [],
        customerNextAction: null,
        exitCriteria: 'Provisioning slot assigned.',
        sourceRefs: [
          {
            policyId: '665e10000000000000000001',
            policyVersion: 1,
            chunkId: 'pol665e-v1-c019',
            title: 'Onboarding Policy',
            page: 4,
            section: 'Approval & provisioning',
            snippet: 'Approved orders enter provisioning within 24 hours.',
          },
        ],
      },
      {
        key: 'service_setup',
        order: 4,
        name: 'Service setup',
        customerDescription: 'Your router is dispatched and external line setup is scheduled.',
        ownerType: 'provider',
        slaHours: 72,
        isTerminal: false,
        requiredDocuments: [],
        commonBlockers: [
          {
            code: 'CABLE_RUN_REQUIRED',
            label: 'External cable run required',
            customerMessage:
              'A fibre cable needs to be run from the street cabinet before activation.',
            typicalResolutionHours: 96,
          },
        ],
        customerNextAction: null,
        exitCriteria: 'Line tested and activated.',
        sourceRefs: [
          {
            policyId: '665e10000000000000000001',
            policyVersion: 1,
            chunkId: 'pol665e-v1-c024',
            title: 'Onboarding Policy',
            page: 5,
            section: 'Service activation',
            snippet: 'Standard fibre setup completes within 72 hours unless civil works are required.',
          },
        ],
      },
      {
        key: 'active',
        order: 5,
        name: 'Active',
        customerDescription: 'Your broadband service is active and ready to use.',
        ownerType: 'system',
        slaHours: null,
        isTerminal: true,
        requiredDocuments: [],
        commonBlockers: [],
        customerNextAction: null,
        exitCriteria: 'Service live.',
        sourceRefs: [
          {
            policyId: '665e10000000000000000001',
            policyVersion: 1,
            chunkId: 'pol665e-v1-c028',
            title: 'Onboarding Policy',
            page: 6,
            section: 'Activation complete',
            snippet: 'Customer receives activation confirmation once line sync is verified.',
          },
        ],
      },
    ],
  },
  {
    id: '665e20000000000000000002',
    name: 'Broadband onboarding v2 (Draft)',
    category: 'onboarding',
    policyId: '665e10000000000000000002',
    policyVersion: 2,
    version: 2,
    status: 'draft',
    generationMeta: {
      confidence: 0.79,
      warnings: [
        "Policy does not state a duration for 'service_setup'; slaHours left null.",
      ],
      generatedAt: '2026-11-29T14:20:00.000Z',
      model: 'claude-sonnet-5-5',
    },
    stages: [
      {
        key: 'application_received',
        order: 1,
        name: 'Application received',
        customerDescription: 'We received your broadband application.',
        ownerType: 'system',
        slaHours: 24,
        isTerminal: false,
        requiredDocuments: [],
        commonBlockers: [],
        customerNextAction: null,
        exitCriteria: 'Order logged.',
        sourceRefs: [
          {
            policyId: '665e10000000000000000002',
            policyVersion: 2,
            chunkId: 'pol665e2-v2-c001',
            title: 'Updated Onboarding Policy 2026',
            page: 1,
            section: 'Intake',
            snippet: 'Applications are validated within 24 hours.',
          },
        ],
      },
      {
        key: 'service_setup',
        order: 2,
        name: 'Service setup',
        customerDescription: 'Engineering team prepares your fibre connection.',
        ownerType: 'provider',
        slaHours: null,
        isTerminal: false,
        requiredDocuments: [],
        commonBlockers: [],
        customerNextAction: null,
        exitCriteria: 'Line active.',
        sourceRefs: [],
      },
      {
        key: 'active',
        order: 3,
        name: 'Active',
        customerDescription: 'Service is live.',
        ownerType: 'system',
        slaHours: null,
        isTerminal: true,
        requiredDocuments: [],
        commonBlockers: [],
        customerNextAction: null,
        exitCriteria: 'Done.',
        sourceRefs: [
          {
            policyId: '665e10000000000000000002',
            policyVersion: 2,
            chunkId: 'pol665e2-v2-c010',
            title: 'Updated Onboarding Policy 2026',
            page: 4,
            section: 'Go Live',
            snippet: 'Service becomes active once line test passes.',
          },
        ],
      },
    ],
  },
];

export const SEED_POLICIES: Policy[] = [
  {
    id: '665e10000000000000000001',
    title: 'Onboarding Policy',
    description: 'Core residential broadband onboarding and KYC policy.',
    category: 'onboarding',
    version: 1,
    file: {
      originalName: 'sample-onboarding-policy.pdf',
      mimeType: 'application/pdf',
      size: 428120,
    },
    status: 'workflow_ready',
    chunkCount: 28,
    pageCount: 6,
    error: null,
    workflowId: '665e20000000000000000001',
    uploadedBy: '665f00000000000000000004',
    createdAt: '2026-11-15T11:30:00.000Z',
  },
  {
    id: '665e10000000000000000002',
    title: 'Updated Onboarding Policy 2026',
    description: 'Draft updated policy awaiting admin review before publish.',
    category: 'onboarding',
    version: 2,
    file: {
      originalName: 'onboarding-policy-v2.pdf',
      mimeType: 'application/pdf',
      size: 512000,
    },
    status: 'workflow_ready',
    chunkCount: 34,
    pageCount: 8,
    error: null,
    workflowId: '665e20000000000000000002',
    uploadedBy: '665f00000000000000000004',
    createdAt: '2026-11-29T14:10:00.000Z',
  },
];

export interface MockAppRecord {
  customerId: string;
  customerName: string;
  tracking: TrackingData;
  documents: ApplicationDocument[];
  events: ApplicationEvent[];
  chat: ChatMessage[];
  messages: CustomerMessage[];
}

export const SEED_APPLICATIONS: MockAppRecord[] = [
  {
    customerId: '665f00000000000000000001',
    customerName: 'Asha Patel',
    tracking: {
      application: {
        id: '665f1c2e8a1b2c3d4e5f6a7b',
        applicationNumber: 'APP-2026-000123',
        status: 'active',
        submittedAt: '2026-11-26T08:00:00.000Z',
        lastActivityAt: '2026-11-29T10:15:00.000Z',
      },
      progress: { currentStageOrder: 2, totalStages: 5, percent: 40 },
      stages: [
        {
          key: 'application_received',
          order: 1,
          name: 'Application received',
          description: 'We have your application and are getting it ready for review.',
          status: 'completed',
          enteredAt: '2026-11-26T08:00:00.000Z',
          completedAt: '2026-11-26T09:00:00.000Z',
          expectedDurationHours: 24,
        },
        {
          key: 'identity_review',
          order: 2,
          name: 'Identity review',
          description: 'We check your ID matches your application.',
          status: 'current',
          enteredAt: '2026-11-26T09:00:00.000Z',
          completedAt: null,
          expectedDurationHours: 48,
        },
        {
          key: 'approved',
          order: 3,
          name: 'Approved',
          description: 'Your application is approved.',
          status: 'upcoming',
          enteredAt: null,
          completedAt: null,
          expectedDurationHours: 24,
        },
        {
          key: 'service_setup',
          order: 4,
          name: 'Service setup',
          description: 'Your router is dispatched and external line setup is scheduled.',
          status: 'upcoming',
          enteredAt: null,
          completedAt: null,
          expectedDurationHours: 72,
        },
        {
          key: 'active',
          order: 5,
          name: 'Active',
          description: 'Your broadband service is active.',
          status: 'upcoming',
          enteredAt: null,
          completedAt: null,
          expectedDurationHours: null,
        },
      ],
      currentStage: {
        key: 'identity_review',
        name: 'Identity review',
        enteredAt: '2026-11-26T09:00:00.000Z',
        elapsedHours: 73.2,
        expectedDurationHours: 48,
      },
      health: {
        isStuck: true,
        severity: 'medium',
        ownerOfDelay: 'customer',
        reasonCodes: ['CUSTOMER_ACTION_OVERDUE', 'SLA_EXCEEDED'],
        title: 'Waiting for you',
        explanation:
          "Your proof of address hasn't been uploaded yet, so identity review can't finish.",
      },
      blocker: null,
      eta: {
        stageCompletion: null,
        activation: null,
        confidence: 'low',
        basis: 'unknown',
        displayText: "We'll confirm a date once your document is received.",
      },
      nextStep: {
        title: 'Upload proof of address',
        description: 'A utility bill or bank statement from the last 3 months.',
        isActionRequiredFromCustomer: true,
        actionRequestId: '665f1c2e8a1b2c3d4e5f6a99',
      },
      openActions: [
        {
          id: '665f1c2e8a1b2c3d4e5f6a99',
          type: 'document',
          title: 'Upload proof of address',
          description: 'A utility bill or bank statement from the last 3 months.',
          documentKey: 'proof_of_address',
          status: 'overdue',
          dueAt: '2026-11-29T09:00:00.000Z',
        },
      ],
      recentEvents: [
        {
          id: 'e1',
          type: 'action_requested',
          title: 'We asked for proof of address',
          description: 'Required to finish identity verification.',
          createdAt: '2026-11-26T09:00:00.000Z',
          visibleToCustomer: true,
        },
        {
          id: 'e0',
          type: 'application_submitted',
          title: 'Application submitted',
          description: 'Full Fibre 500 Mbps application received.',
          createdAt: '2026-11-26T08:00:00.000Z',
          visibleToCustomer: true,
        },
      ],
      explanationMeta: {
        source: 'rag',
        confidence: 0.86,
        generatedAt: '2026-11-29T10:15:00.000Z',
        citations: [
          {
            policyId: '665e10000000000000000001',
            policyVersion: 1,
            chunkId: 'pol665e-v1-c014',
            title: 'Onboarding Policy',
            page: 3,
            section: 'Identity verification',
            snippet: 'Applicants must provide proof of address dated within 3 months.',
          },
        ],
      },
    },
    documents: [],
    events: [
      {
        id: 'e1',
        type: 'action_requested',
        title: 'We asked for proof of address',
        description: 'Required to finish identity verification.',
        createdAt: '2026-11-26T09:00:00.000Z',
        visibleToCustomer: true,
      },
      {
        id: 'e_int_1',
        type: 'note_added',
        title: 'Internal note added',
        description: null,
        internalNote: 'Customer has not yet opened upload link.',
        actorType: 'manager',
        visibleToCustomer: false,
        createdAt: '2026-11-28T11:00:00.000Z',
      },
      {
        id: 'e0',
        type: 'application_submitted',
        title: 'Application submitted',
        description: 'Full Fibre 500 Mbps application received.',
        createdAt: '2026-11-26T08:00:00.000Z',
        visibleToCustomer: true,
      },
    ],
    chat: [
      {
        id: 'c1',
        role: 'assistant',
        content:
          'Identity review normally takes up to 48 hours. Yours is waiting on your proof of address.',
        citations: [
          {
            policyId: '665e10000000000000000001',
            policyVersion: 1,
            chunkId: 'pol665e-v1-c014',
            title: 'Onboarding Policy',
            page: 3,
            section: 'Identity verification',
            snippet: 'Applicants must provide proof of address dated within 3 months.',
          },
        ],
        confidence: 0.82,
        intent: 'status_question',
        escalated: false,
        escalationReason: null,
        suggestedFollowUps: ['What documents are accepted?'],
      },
    ],
    messages: [],
  },
  {
    customerId: '665f00000000000000000001',
    customerName: 'Asha Patel',
    tracking: {
      application: {
        id: '665f1c2e8a1b2c3d4e5f6a8c',
        applicationNumber: 'APP-2026-000124',
        status: 'active',
        submittedAt: '2026-11-27T10:00:00.000Z',
        lastActivityAt: '2026-11-29T15:00:00.000Z',
      },
      progress: { currentStageOrder: 3, totalStages: 5, percent: 60 },
      stages: [
        {
          key: 'application_received',
          order: 1,
          name: 'Application received',
          description: 'We have your application.',
          status: 'completed',
          enteredAt: '2026-11-27T10:00:00.000Z',
          completedAt: '2026-11-27T11:00:00.000Z',
          expectedDurationHours: 24,
        },
        {
          key: 'identity_review',
          order: 2,
          name: 'Identity review',
          description: 'ID verified.',
          status: 'completed',
          enteredAt: '2026-11-27T11:00:00.000Z',
          completedAt: '2026-11-28T09:00:00.000Z',
          expectedDurationHours: 48,
        },
        {
          key: 'approved',
          order: 3,
          name: 'Approved',
          description: 'Your application is approved.',
          status: 'current',
          enteredAt: '2026-11-28T09:00:00.000Z',
          completedAt: null,
          expectedDurationHours: 24,
        },
        {
          key: 'service_setup',
          order: 4,
          name: 'Service setup',
          description: 'Router & line setup.',
          status: 'upcoming',
          enteredAt: null,
          completedAt: null,
          expectedDurationHours: 72,
        },
        {
          key: 'active',
          order: 5,
          name: 'Active',
          description: 'Your broadband service is active.',
          status: 'upcoming',
          enteredAt: null,
          completedAt: null,
          expectedDurationHours: null,
        },
      ],
      currentStage: {
        key: 'approved',
        name: 'Approved',
        enteredAt: '2026-11-28T09:00:00.000Z',
        elapsedHours: 14.5,
        expectedDurationHours: 24,
      },
      health: {
        isStuck: false,
        severity: 'none',
        ownerOfDelay: null,
        reasonCodes: [],
        title: 'On track',
        explanation:
          'Your application is approved and moving smoothly toward service setup.',
      },
      blocker: null,
      eta: {
        stageCompletion: '2026-12-01T09:00:00.000Z',
        activation: '2026-12-04T09:00:00.000Z',
        confidence: 'high',
        basis: 'sla',
        displayText: 'Estimated activation by 4 Dec 2026.',
      },
      nextStep: {
        title: 'No action needed',
        description: 'Our provisioning team is preparing your router shipment.',
        isActionRequiredFromCustomer: false,
        actionRequestId: null,
      },
      openActions: [],
      recentEvents: [
        {
          id: 'e124',
          type: 'stage_entered',
          title: 'Application approved',
          description: 'Ready for service setup.',
          createdAt: '2026-11-28T09:00:00.000Z',
          visibleToCustomer: true,
        },
      ],
      explanationMeta: {
        source: 'rag',
        confidence: 0.91,
        generatedAt: '2026-11-29T15:00:00.000Z',
        citations: [
          {
            policyId: '665e10000000000000000001',
            policyVersion: 1,
            chunkId: 'pol665e-v1-c019',
            title: 'Onboarding Policy',
            page: 4,
            section: 'Approval & provisioning',
            snippet: 'Approved orders enter provisioning within 24 hours.',
          },
        ],
      },
    },
    documents: [],
    events: [],
    chat: [],
    messages: [],
  },
  {
    customerId: '665f00000000000000000002',
    customerName: 'Liam Brooks',
    tracking: {
      application: {
        id: '665f1c2e8a1b2c3d4e5f6a9d',
        applicationNumber: 'APP-2026-000125',
        status: 'active',
        submittedAt: '2026-11-20T09:00:00.000Z',
        lastActivityAt: '2026-11-28T11:00:00.000Z',
      },
      progress: { currentStageOrder: 4, totalStages: 5, percent: 80 },
      stages: [
        {
          key: 'application_received',
          order: 1,
          name: 'Application received',
          description: 'Order logged.',
          status: 'completed',
          enteredAt: '2026-11-20T09:00:00.000Z',
          completedAt: '2026-11-20T12:00:00.000Z',
          expectedDurationHours: 24,
        },
        {
          key: 'identity_review',
          order: 2,
          name: 'Identity review',
          description: 'ID checked.',
          status: 'completed',
          enteredAt: '2026-11-20T12:00:00.000Z',
          completedAt: '2026-11-21T16:00:00.000Z',
          expectedDurationHours: 48,
        },
        {
          key: 'approved',
          order: 3,
          name: 'Approved',
          description: 'Order approved.',
          status: 'completed',
          enteredAt: '2026-11-21T16:00:00.000Z',
          completedAt: '2026-11-22T10:00:00.000Z',
          expectedDurationHours: 24,
        },
        {
          key: 'service_setup',
          order: 4,
          name: 'Service setup',
          description: 'External fibre cable & router setup.',
          status: 'current',
          enteredAt: '2026-11-22T10:00:00.000Z',
          completedAt: null,
          expectedDurationHours: 72,
        },
        {
          key: 'active',
          order: 5,
          name: 'Active',
          description: 'Service active.',
          status: 'upcoming',
          enteredAt: null,
          completedAt: null,
          expectedDurationHours: null,
        },
      ],
      currentStage: {
        key: 'service_setup',
        name: 'Service setup',
        enteredAt: '2026-11-22T10:00:00.000Z',
        elapsedHours: 168.0,
        expectedDurationHours: 72,
      },
      health: {
        isStuck: true,
        severity: 'high',
        ownerOfDelay: 'provider',
        reasonCodes: ['SLA_EXCEEDED', 'BLOCKER_ACTIVE'],
        title: 'Taking longer than usual',
        explanation:
          'A fibre cable needs to be run from the street cabinet before activation.',
      },
      blocker: {
        code: 'CABLE_RUN_REQUIRED',
        label: 'External cable run required',
        customerMessage:
          'A fibre cable needs to be run from the street cabinet before activation.',
        note: 'Civil crew scheduled.',
        since: '2026-11-25T09:00:00.000Z',
        estimatedResolutionAt: '2026-12-03T17:00:00.000Z',
      },
      eta: {
        stageCompletion: '2026-12-03T17:00:00.000Z',
        activation: '2026-12-03T17:00:00.000Z',
        confidence: 'medium',
        basis: 'manager_override',
        displayText: 'Updated estimate: 3 Dec 2026.',
      },
      nextStep: {
        title: 'No action needed',
        description: 'Our engineering crew is handling the street cable run.',
        isActionRequiredFromCustomer: false,
        actionRequestId: null,
      },
      openActions: [],
      recentEvents: [
        {
          id: 'e125',
          type: 'blocker_added',
          title: 'External cable run required',
          description: 'Engineering team assigned street cabinet cable work.',
          createdAt: '2026-11-25T09:00:00.000Z',
          visibleToCustomer: true,
        },
      ],
      explanationMeta: {
        source: 'rag',
        confidence: 0.89,
        generatedAt: '2026-11-29T11:00:00.000Z',
        citations: [
          {
            policyId: '665e10000000000000000001',
            policyVersion: 1,
            chunkId: 'pol665e-v1-c024',
            title: 'Onboarding Policy',
            page: 5,
            section: 'Service activation',
            snippet:
              'Standard fibre setup completes within 72 hours unless civil works are required.',
          },
        ],
      },
    },
    documents: [],
    events: [],
    chat: [],
    messages: [],
  },
];

export const SEED_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'n1',
    applicationId: '665f1c2e8a1b2c3d4e5f6a7b',
    type: 'action_requested',
    title: 'Proof of address required',
    body: 'Please upload a utility bill or bank statement from the last 3 months.',
    readAt: null,
    createdAt: '2026-11-29T09:00:00.000Z',
  },
];

export const SEED_SUMMARIES: SummaryReport[] = [
  {
    id: 'sum_1',
    scope: 'portfolio',
    applicationId: null,
    generatedBy: '665f00000000000000000003',
    stats: {
      totalCases: 3,
      stuckCases: 2,
      bySeverity: { none: 1, low: 0, medium: 1, high: 1 },
      byStage: { identity_review: 1, approved: 1, service_setup: 1 },
      byOwner: { customer: 1, provider: 1 },
    },
    content: {
      headline: '2 of 3 active cases are stuck; 1 is high severity in service setup.',
      overview:
        'Delays are split between an external cable run in service setup and an overdue proof of address in identity review.',
      patterns: [
        '1 case has blocker CABLE_RUN_REQUIRED in service_setup',
        '1 case has overdue customer document action in identity_review',
      ],
      issues: [
        {
          applicationId: '665f1c2e8a1b2c3d4e5f6a9d',
          applicationNumber: 'APP-2026-000125',
          severity: 'high',
          issue: 'Service setup is 96 hours over its 72-hour SLA.',
          rootCause: 'CABLE_RUN_REQUIRED active since 25 Nov.',
          ownerOfDelay: 'provider',
          recommendedAction: 'Confirm civil crew completion window and reassure the customer.',
          citations: [
            {
              policyId: '665e10000000000000000001',
              policyVersion: 1,
              chunkId: 'pol665e-v1-c024',
              title: 'Onboarding Policy',
              page: 5,
              section: 'Service activation',
              snippet:
                'Standard fibre setup completes within 72 hours unless civil works are required.',
            },
          ],
        },
        {
          applicationId: '665f1c2e8a1b2c3d4e5f6a7b',
          applicationNumber: 'APP-2026-000123',
          severity: 'medium',
          issue: 'Identity review exceeded 48 hours with overdue customer action.',
          rootCause: 'Proof of address action overdue since 29 Nov.',
          ownerOfDelay: 'customer',
          recommendedAction: 'Send a friendly reminder with accepted document examples.',
          citations: [
            {
              policyId: '665e10000000000000000001',
              policyVersion: 1,
              chunkId: 'pol665e-v1-c014',
              title: 'Onboarding Policy',
              page: 3,
              section: 'Identity verification',
              snippet: 'Applicants must provide proof of address dated within 3 months.',
            },
          ],
        },
      ],
      customerDrafts: [
        {
          applicationId: '665f1c2e8a1b2c3d4e5f6a9d',
          message:
            'Hi Liam, our engineering team is completing the street cabinet cable run for your fibre connection. Our current estimate is 3 Dec 2026 and no action is needed from you.',
        },
        {
          applicationId: '665f1c2e8a1b2c3d4e5f6a7b',
          message:
            'Hi Asha, your application is waiting on a proof of address (utility bill or bank statement from the last 3 months). Once uploaded, we can finish your identity review right away.',
        },
      ],
    },
    confidence: 0.85,
    source: 'rag',
    createdAt: '2026-11-29T16:00:00.000Z',
  },
];

export const SEED_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: 'aud_1',
    actorId: '665f00000000000000000004',
    actorRole: 'admin',
    action: 'workflow.publish',
    targetType: 'workflow',
    targetId: '665e20000000000000000001',
    createdAt: '2026-11-15T12:00:00.000Z',
  },
];

export function buildManagerRow(rec: MockAppRecord): ManagerApplicationRow {
  const t = rec.tracking;
  return {
    id: t.application.id,
    applicationNumber: t.application.applicationNumber,
    customerName: rec.customerName,
    currentStageKey: t.currentStage.key,
    currentStageName: t.currentStage.name,
    status: t.application.status,
    health: {
      isStuck: t.health.isStuck,
      severity: t.health.severity,
      ownerOfDelay: t.health.ownerOfDelay,
      reasonCodes: t.health.reasonCodes,
      elapsedHours: t.currentStage.elapsedHours,
      slaHours: t.currentStage.expectedDurationHours,
      evaluatedAt: t.explanationMeta.generatedAt,
    },
    eta: {
      stageCompletion: t.eta.stageCompletion,
      activation: t.eta.activation,
      confidence: t.eta.confidence,
      basis: t.eta.basis,
    },
    openActionCount: t.openActions.filter((a) => a.status === 'open' || a.status === 'overdue')
      .length,
    lastActivityAt: t.application.lastActivityAt,
    createdAt: t.application.submittedAt,
  };
}

export function computeStats(records: MockAppRecord[]): ManagerDashboardStats {
  const active = records.filter((r) => r.tracking.application.status === 'active');
  const stuck = active.filter((r) => r.tracking.health.isStuck);
  const bySeverity = { none: 0, low: 0, medium: 0, high: 0 };
  const byOwner = { customer: 0, provider: 0 };
  for (const r of active) {
    bySeverity[r.tracking.health.severity] += 1;
    if (r.tracking.health.ownerOfDelay === 'customer') byOwner.customer += 1;
    if (r.tracking.health.ownerOfDelay === 'provider') byOwner.provider += 1;
  }
  const published = SEED_WORKFLOWS.find((w) => w.status === 'published');
  const byStage = (published?.stages ?? []).map((s) => {
    const inStage = active.filter((r) => r.tracking.currentStage.key === s.key);
    return {
      stageKey: s.key,
      name: s.name,
      count: inStage.length,
      stuckCount: inStage.filter((r) => r.tracking.health.isStuck).length,
    };
  });
  return {
    totalActive: active.length,
    stuck: stuck.length,
    bySeverity,
    byStage,
    byOwner,
    completedLast7Days: records.filter((r) => r.tracking.application.status === 'completed').length,
    avgHoursToActivation: 112,
  };
}

export function toApplicationSummary(rec: MockAppRecord): ApplicationSummary {
  const t = rec.tracking;
  return {
    id: t.application.id,
    applicationNumber: t.application.applicationNumber,
    status: t.application.status,
    currentStageKey: t.currentStage.key,
    currentStageName: t.currentStage.name,
    isStuck: t.health.isStuck,
    severity: t.health.severity,
    activationEta: t.eta.activation,
    lastActivityAt: t.application.lastActivityAt,
    createdAt: t.application.submittedAt,
  };
}
