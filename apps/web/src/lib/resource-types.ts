export const RESOURCE_TYPES = [
  { value: "AWS::S3::Bucket", label: "S3 bucket" },
  { value: "AWS::IAM::Policy", label: "IAM policy" },
  { value: "AWS::IAM::User", label: "IAM user" },
  { value: "AWS::EC2::SecurityGroup", label: "Security group" },
  { value: "AWS::EC2::Volume", label: "EBS volume" },
  { value: "AWS::RDS::DBInstance", label: "RDS instance" },
  { value: "AWS::Account", label: "Account settings" },
] as const;

export function resourceTypeLabel(value: string): string {
  return RESOURCE_TYPES.find((t) => t.value === value)?.label ?? value;
}
