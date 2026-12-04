import CleanupDialog from "../components/CleanupDialog";

type Props = {
  open: boolean;
  /** 当前生效的自动清理保留期（天） */
  retentionDays: number;
  onClose: () => void;
  /** 保留期保存成功后同步父组件（页面描述文案用） */
  onRetentionChanged: (days: number) => void;
  /** 立即清理成功后父组件刷新列表 */
  onCleaned: () => void;
};

/** 运行记录清理：共享 CleanupDialog 的薄封装（多一个「仅清理失败记录」勾选）。 */
export default function RunsCleanupDialog(props: Props) {
  return (
    <CleanupDialog
      {...props}
      title="清理运行记录"
      retentionUrl="/api/runs/retention"
      cleanupUrl="/api/runs/cleanup"
      autoDescription="超过保留期的记录由调度器自动删除。"
      cleanedToast={deleted => `已清理 ${deleted} 条记录`}
      withFailedOnly
      immediateDescription={(cutoff, failedOnly) => (
        <>
          将删除 <span className="font-medium text-fg tnum">{cutoff}</span>{" "}
          之前的{failedOnly ? "失败" : "全部"}记录，删除后无法恢复。
        </>
      )}
    />
  );
}
