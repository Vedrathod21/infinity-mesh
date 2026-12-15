/**
 * Infinity Mesh — Intelligent Scheduling & Partition Aggregation Engine
 * Cloud Dynasty Edition
 */

function scoreNodeForJob(node, job, getRep) {
  if (node.status !== 'online' || node.currentJob) return -1;
  if (Date.now() - node.lastSeen > 45000) return -1;

  const caps = node.capabilities || {};
  // Enforce node workload preferences if configured by volunteer
  if (Array.isArray(caps.allowedTypes) && caps.allowedTypes.length > 0) {
    if (!caps.allowedTypes.includes(job.type)) return -1;
  }

  // Enforce node-side battery safety guard
  if (caps.batteryLevel != null && caps.minBattery != null && !caps.charging && caps.batteryLevel < caps.minBattery) {
    return -1;
  }

  // Quorum jobs must be verified by distinct volunteer nodes
  if ((job.quorum || 1) > 1) {
    if (Array.isArray(job.quorumParticipants) && job.quorumParticipants.includes(node.id)) {
      return -1;
    }
    if (Array.isArray(job.quorumSubmissions) && job.quorumSubmissions.some(s => s.nodeId === node.id)) {
      return -1;
    }
  }

  const rep = getRep(node.id).score;
  let score = 15 + rep * 0.45;

  if (['embedding', 'classify', 'llm-tiny'].includes(job.type)) {
    if (caps.transformers) score += 85;
    if (caps.webgpu) score += 45;
  } else if (['image', 'upscale', 'video'].includes(job.type)) {
    if (caps.webgpu) score += 55;
    if (caps.canvas) score += 20;
  } else if (['cpu', 'wasm', 'webgpu'].includes(job.type)) {
    if (job.type === 'webgpu' && caps.webgpu) score += 90;
    if (job.type === 'wasm' && caps.wasm) score += 40;
    score += Math.min((caps.cores || 2) * 8, 64);
  }

  if (caps.benchmarkOps) {
    score += Math.min(25, Math.floor(caps.benchmarkOps / 50));
  }
  if (caps.memoryGB) score += Math.min(caps.memoryGB * 4, 32);
  if (caps.cpuLimit) score += Math.floor(caps.cpuLimit / 10);

  // Latency penalty
  if (caps.pingMs != null) {
    score -= Math.min(20, Math.floor(caps.pingMs / 40));
  }

  // Low battery penalty
  if (caps.batteryLevel != null && caps.batteryLevel < 20 && !caps.charging) {
    score -= 40;
  }

  // Avoid assigning a retry back to the node that just failed it if another node is available
  if (Array.isArray(job.failedNodes) && job.failedNodes.includes(node.id)) {
    score -= 50;
  }

  return Math.max(1, score);
}

function enqueueJobSorted(jobQueue, job) {
  jobQueue.push(job);
  jobQueue.sort((a, b) => {
    const pDiff = (b.priority || 1) - (a.priority || 1);
    if (pDiff !== 0) return pDiff;
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
}

function updateParentAggregation(jobs, parentId, pushEvent) {
  if (!parentId) return null;
  const parent = jobs.get(parentId);
  if (!parent || !Array.isArray(parent.childIds)) return null;

  const children = parent.childIds.map(id => jobs.get(id)).filter(Boolean);
  const completed = children.filter(c => c.status === 'completed');
  const failed = children.filter(c => c.status === 'failed');

  parent.progress = Math.round(((completed.length + failed.length) / Math.max(1, children.length)) * 100);

  if (completed.length + failed.length < children.length) {
    parent.status = children.some(c => c.status === 'running') ? 'running' : 'pending';
    return parent;
  }

  if (failed.length === children.length) {
    parent.status = 'failed';
    parent.error = 'All partitioned subtasks failed';
  } else {
    parent.status = 'completed';
    parent.completedAt = Date.now();
    const totalChecksum = completed.reduce((sum, c) => sum + (Number(c.result?.checksum) || 0), 0);
    const totalComputeMs = completed.reduce((sum, c) => sum + (Number(c.computeMs) || 0), 0);
    parent.computeMs = totalComputeMs;
    parent.creditsAwarded = completed.reduce((sum, c) => sum + (Number(c.creditsAwarded) || 0), 0);
    parent.result = {
      type: 'partitioned',
      partsCompleted: completed.length,
      partsFailed: failed.length,
      totalParts: children.length,
      aggregatedChecksum: Number(totalChecksum.toFixed(4)),
      subResults: completed.map(c => ({
        part: c.payload?.part,
        nodeId: c.assignedNode,
        computeMs: c.computeMs,
        checksum: c.result?.checksum
      }))
    };
    pushEvent('partitioned_aggregated', {
      parentId: parent.id,
      partsCompleted: completed.length,
      checksum: parent.result.aggregatedChecksum
    });
  }
  return parent;
}

module.exports = {
  scoreNodeForJob,
  enqueueJobSorted,
  updateParentAggregation
};
